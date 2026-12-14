/*
  ============================================================================
  JoyForce — Firmware do dispositivo (módulo M1 da ERS)
  Placa: ESP32 (DevKit v1 ou similar)   Sensor: MPU-6050 (I2C)
  Versão do firmware: 1.2.0
  ============================================================================

  O QUE ESTE FIRMWARE FAZ
  - Lê o MPU-6050 a 200 Hz e calcula a inclinação em dois eixos
    (filtro complementar acelerômetro + giroscópio).
  - Detecta sozinho como o MPU está montado (deitado, em pé, de cabeça
    para baixo) e usa a posição em que ele estava ao ligar como 0°.
  - Converte cada eixo para a faixa −1000…+1000, onde ±1000 equivale a
    ±THETA_MAX graus (ERS, Glossário "Curso").
  - Envia amostras a 50 Hz pela USB serial, uma linha JSON por amostra
    (ERS, Apêndice C). Não aplica regra clínica: repetições, amplitude e
    precisão são calculadas no servidor (M6).
  - 1.2.0: guarda na memória do ESP32 (NVS) qual eixo é "frente" e qual é
    "lado" (comando ORI). Necessário quando o MPU fica EM PÉ dentro do
    rebatedor: o ajuste feito uma vez vale em qualquer computador/navegador.

  LIGAÇÕES (hardware: apenas ESP32 + MPU-6050)
    MPU-6050 VCC -> 3V3 do ESP32
    MPU-6050 GND -> GND
    MPU-6050 SDA -> GPIO 21
    MPU-6050 SCL -> GPIO 22
    MPU-6050 AD0 -> GND (endereço 0x68) — se ficar solto, o código também
                    procura o sensor em 0x69
  Alimentação apenas pela USB 5 V (RNF21).

  AO LIGAR
  - Deixe o dispositivo PARADO, na posição de repouso, por ~2 s.
  - No Monitor Serial (115200 baud) aparece uma linha {"boot":...} com o
    resultado da detecção do sensor e, a cada 2 s, {"status":"aguardando HELLO"}.
  - Digite HELLO e pressione Enter. Funciona com qualquer opção de fim de
    linha do Monitor Serial, inclusive "No line ending".

  PROTOCOLO (USB serial, 115200 baud, linhas terminadas em \n)
    Navegador -> dispositivo:  HELLO
    Dispositivo -> navegador:  {"id":"JF-1A2B","fw":"1.2.0","fs":false,"amax":[45,45],"imu":true,"ori":[0,1,1]}
    Em seguida, a cada 20 ms:  {"t":12345,"x":-312,"y":874,"f":null,"c":"5A"}
    Linhas que não têm "t" (boot, status, ack, err) são informativas e o
    navegador (M2) deve ignorá-las.

    Comandos extras (extensão do Apêndice C):
      STOP  -> para o envio de amostras            resposta {"ack":"STOP"}
      ZERO  -> usa a posição atual como 0° nos dois eixos   resposta {"ack":"ZERO"}
      ORI s x y -> grava a orientação na memória (sobrevive a desligar)
                   s = 1 troca os eixos x/y, 0 não troca; x, y = 1 ou -1 (sinal)
                   ex.: ORI 1 1 -1      resposta {"ack":"ORI","ori":[1,1,-1]}
      ORI   -> só informa a orientação atual        resposta {"ack":"ORI","ori":[...]}
    O campo "ori" do HELLO indica que o firmware guarda a orientação; nesse caso
    o navegador não aplica correção própria (evita corrigir duas vezes).

  SOMA DE VERIFICAÇÃO (campo "c")
    XOR de todos os bytes da linha, do "{" inicial até a vírgula que
    antecede "c" (inclusive), em 2 dígitos hexadecimais maiúsculos.
    Verificação no navegador (M2), em JavaScript:

      function checksumOk(line) {
        const i = line.lastIndexOf('"c":"');
        if (i < 0) return false;
        let x = 0;
        for (let k = 0; k < i; k++) x ^= line.charCodeAt(k);
        return x === parseInt(line.substr(i + 5, 2), 16);
      }

  DEPENDÊNCIAS: nenhuma além do core ESP32 do Arduino (Wire e Preferences
  já vêm com ele).
  ============================================================================
*/

#include <Arduino.h>
#include <Wire.h>
#include <Preferences.h>
#include <math.h>

// ----------------------------- Configuração ---------------------------------
#define FW_VERSION   "1.2.0"
#define SERIAL_BAUD  115200

#define PIN_SDA      21
#define PIN_SCL      22

// Ângulo que corresponde a ±1000 unidades (θmax, questão Q-01 da ERS).
const float THETA_MAX_X = 45.0f;
const float THETA_MAX_Y = 45.0f;

// Orientação PADRÃO, usada só até a primeira gravação pelo comando ORI
// (a página "Ajustar orientação" grava sozinha). Também dá para fixar aqui.
const int8_t SIGN_X_PADRAO  = 1;     // -1 se o eixo X ficar ao contrário
const int8_t SIGN_Y_PADRAO  = 1;     // -1 se o eixo Y ficar ao contrário
const bool   SWAP_XY_PADRAO = false; // true se o movimento lateral aparecer em "y"

const uint32_t SAMPLE_PERIOD_US = 20000;   // 50 Hz de envio (RNF02)
const uint32_t IMU_PERIOD_US    = 5000;    // 200 Hz de leitura do sensor
const float    FILTER_ALPHA     = 0.98f;   // peso do giroscópio no filtro
const uint16_t GYRO_CAL_SAMPLES = 500;     // ~1 s parado no boot
const uint32_t CMD_TIMEOUT_MS   = 150;     // aceita comando sem fim de linha
const uint32_t STATUS_PERIOD_MS = 2000;

const bool     HAS_FORCE_SENSOR = false;   // não há célula de carga

// ----------------------------- Registradores --------------------------------
const uint8_t REG_SMPLRT_DIV   = 0x19;
const uint8_t REG_CONFIG       = 0x1A;
const uint8_t REG_GYRO_CONFIG  = 0x1B;
const uint8_t REG_ACCEL_CONFIG = 0x1C;
const uint8_t REG_ACCEL_XOUT_H = 0x3B;
const uint8_t REG_PWR_MGMT_1   = 0x6B;
const uint8_t REG_WHO_AM_I     = 0x75;

const float ACCEL_LSB_PER_G   = 16384.0f;  // faixa ±2 g
const float GYRO_LSB_PER_DPS  = 65.5f;     // faixa ±500 °/s

// ----------------------------- Estado ---------------------------------------
struct Vec3 { float v[3]; };               // índices 0 = X, 1 = Y, 2 = Z do sensor

uint8_t mpuAddr = 0;                       // 0 = não encontrado
uint8_t whoAmI = 0;
bool    imuOk = false;
bool    streaming = false;

// Orientação em uso (carregada da memória NVS no boot).
Preferences prefs;
int8_t  signX = SIGN_X_PADRAO;
int8_t  signY = SIGN_Y_PADRAO;
bool    swapXY = SWAP_XY_PADRAO;

// Montagem detectada: eixos do sensor usados como "frente", "lado" e "cima".
uint8_t axA = 0, axB = 1, axUp = 2;
float   sgB = 1.0f, sgUp = 1.0f;
const char *mountName = "?";

float gyroBias[3] = {0, 0, 0};
float rollDeg = 0.0f, pitchDeg = 0.0f;     // ângulos filtrados
float zeroRoll = 0.0f, zeroPitch = 0.0f;   // posição de repouso = 0°

uint32_t lastImuUs = 0, nextImuUs = 0, nextSampleUs = 0;
uint32_t lastStatusMs = 0, lastCharMs = 0;

char    deviceId[12];
char    cmdBuf[32];
uint8_t cmdLen = 0;

// ----------------------------- I2C / MPU-6050 -------------------------------
bool mpuWrite(uint8_t reg, uint8_t value) {
  Wire.beginTransmission(mpuAddr);
  Wire.write(reg);
  Wire.write(value);
  return Wire.endTransmission() == 0;
}

bool mpuRead(uint8_t reg, uint8_t *buf, uint8_t len) {
  Wire.beginTransmission(mpuAddr);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom(mpuAddr, len) != len) return false;
  for (uint8_t i = 0; i < len; i++) buf[i] = Wire.read();
  return true;
}

bool i2cPresent(uint8_t addr) {
  Wire.beginTransmission(addr);
  return Wire.endTransmission() == 0;
}

// Lista no Monitor Serial todos os dispositivos I2C encontrados.
void printI2cScan() {
  Serial.print("{\"i2c\":[");
  bool first = true;
  for (uint8_t a = 1; a < 127; a++) {
    if (i2cPresent(a)) {
      Serial.printf("%s\"0x%02X\"", first ? "" : ",", a);
      first = false;
    }
  }
  Serial.println("]}");
}

bool mpuInit() {
  if (i2cPresent(0x68))      mpuAddr = 0x68;
  else if (i2cPresent(0x69)) mpuAddr = 0x69;
  else return false;

  if (!mpuRead(REG_WHO_AM_I, &whoAmI, 1)) return false;
  // MPU-6050 original responde 0x68; clones comuns respondem 0x70, 0x72 ou 0x98.
  if (whoAmI == 0x00 || whoAmI == 0xFF) return false;

  if (!mpuWrite(REG_PWR_MGMT_1, 0x01)) return false;  // acorda, clock do giroscópio
  delay(100);
  if (!mpuWrite(REG_CONFIG, 0x03)) return false;       // passa-baixa ~44 Hz
  if (!mpuWrite(REG_SMPLRT_DIV, 0x04)) return false;   // 200 Hz
  if (!mpuWrite(REG_GYRO_CONFIG, 0x08)) return false;  // ±500 °/s
  if (!mpuWrite(REG_ACCEL_CONFIG, 0x00)) return false; // ±2 g
  return true;
}

bool readImu(Vec3 &acc, Vec3 &gyr) {
  uint8_t b[14];
  if (!mpuRead(REG_ACCEL_XOUT_H, b, 14)) return false;
  for (uint8_t i = 0; i < 3; i++) {
    acc.v[i] = (int16_t)((b[2 * i] << 8) | b[2 * i + 1]) / ACCEL_LSB_PER_G;
    gyr.v[i] = (int16_t)((b[8 + 2 * i] << 8) | b[9 + 2 * i]);   // bruto, LSB
  }
  return true;
}

// ----------------------------- Montagem -------------------------------------
// Escolhe o eixo que aponta para cima (o de maior gravidade em repouso) e
// monta um trio destro (A, B, Cima) para o filtro funcionar em qualquer
// posição: MPU deitado, em pé na protoboard ou invertido.
void detectMounting(const float accMean[3]) {
  uint8_t up = 0;
  for (uint8_t i = 1; i < 3; i++)
    if (fabsf(accMean[i]) > fabsf(accMean[up])) up = i;
  float s = accMean[up] >= 0 ? 1.0f : -1.0f;

  axUp = up;
  axA  = (up + 1) % 3;                     // permutação cíclica: mantém o trio destro
  axB  = (up + 2) % 3;
  sgUp = s;
  sgB  = s;                                // girar 180° inverte B e Cima juntos

  static const char *names[3][2] = {
    {"em pe, eixo X para baixo", "em pe, eixo X para cima"},
    {"em pe, eixo Y para baixo", "em pe, eixo Y para cima"},
    {"deitado, chip para baixo", "deitado, chip para cima"}};
  mountName = names[up][s > 0 ? 1 : 0];
}

// Ângulos absolutos só pelo acelerômetro, já no referencial da montagem.
void accelAngles(const Vec3 &acc, float &roll, float &pitch) {
  float a  = acc.v[axA];
  float b  = sgB  * acc.v[axB];
  float up = sgUp * acc.v[axUp];
  roll  = atan2f(b, up) * RAD_TO_DEG;                      // rotação em torno de A
  pitch = atan2f(-a, sqrtf(b * b + up * up)) * RAD_TO_DEG;  // rotação em torno de B
}

// Com o dispositivo parado: desvio do giroscópio, montagem e posição zero.
void calibrate() {
  float accSum[3] = {0, 0, 0}, gyrSum[3] = {0, 0, 0};
  uint16_t n = 0;
  Vec3 acc, gyr;
  for (uint16_t i = 0; i < GYRO_CAL_SAMPLES; i++) {
    if (readImu(acc, gyr)) {
      for (uint8_t k = 0; k < 3; k++) { accSum[k] += acc.v[k]; gyrSum[k] += gyr.v[k]; }
      n++;
    }
    delay(2);
  }
  if (n == 0) { imuOk = false; return; }

  float accMean[3];
  for (uint8_t k = 0; k < 3; k++) { accMean[k] = accSum[k] / n; gyroBias[k] = gyrSum[k] / n; }
  detectMounting(accMean);

  Vec3 m = {{accMean[0], accMean[1], accMean[2]}};
  accelAngles(m, rollDeg, pitchDeg);
  zeroRoll = rollDeg;                      // posição de repouso = 0° nos dois eixos
  zeroPitch = pitchDeg;
}

void updateFilter() {
  Vec3 acc, gyr;
  uint32_t now = micros();
  if (!readImu(acc, gyr)) return;          // falha de leitura: mantém o último ângulo

  float dt = (now - lastImuUs) / 1e6f;
  lastImuUs = now;
  if (dt <= 0.0f || dt > 0.1f) dt = IMU_PERIOD_US / 1e6f;

  float rollAcc, pitchAcc;
  accelAngles(acc, rollAcc, pitchAcc);

  // Velocidades angulares no referencial da montagem.
  float rateA = (gyr.v[axA] - gyroBias[axA]) / GYRO_LSB_PER_DPS;
  float rateB = sgB * (gyr.v[axB] - gyroBias[axB]) / GYRO_LSB_PER_DPS;

  rollDeg  = FILTER_ALPHA * (rollDeg  + rateA * dt) + (1.0f - FILTER_ALPHA) * rollAcc;
  pitchDeg = FILTER_ALPHA * (pitchDeg + rateB * dt) + (1.0f - FILTER_ALPHA) * pitchAcc;
}

// ----------------------------- Orientação (NVS) -----------------------------
void loadOrientation() {
  prefs.begin("joyforce", true);                 // somente leitura
  swapXY = prefs.getBool("swap", SWAP_XY_PADRAO);
  signX  = prefs.getChar("sx", SIGN_X_PADRAO);
  signY  = prefs.getChar("sy", SIGN_Y_PADRAO);
  prefs.end();
  if (signX != 1 && signX != -1) signX = 1;      // proteção contra valor corrompido
  if (signY != 1 && signY != -1) signY = 1;
}

bool saveOrientation() {
  if (!prefs.begin("joyforce", false)) return false;
  bool ok = prefs.putBool("swap", swapXY) > 0;
  ok = prefs.putChar("sx", signX) > 0 && ok;
  ok = prefs.putChar("sy", signY) > 0 && ok;
  prefs.end();
  return ok;
}

void sendOrientationAck() {
  Serial.printf("{\"ack\":\"ORI\",\"ori\":[%d,%d,%d]}\n", swapXY ? 1 : 0, signX, signY);
}

// "ORI" sozinho informa; "ORI s x y" grava. Retorna false se o formato estiver errado.
bool handleOrientationCommand(const char *args) {
  while (*args == ' ') args++;
  if (*args == '\0') { sendOrientationAck(); return true; }
  int s, x, y;
  if (sscanf(args, "%d %d %d", &s, &x, &y) != 3) return false;
  if ((s != 0 && s != 1) || (x != 1 && x != -1) || (y != 1 && y != -1)) return false;
  swapXY = (s == 1);
  signX = (int8_t)x;
  signY = (int8_t)y;
  if (!saveOrientation()) {
    Serial.println("{\"err\":\"nao foi possivel gravar a orientacao na memoria\"}");
  }
  sendOrientationAck();
  return true;
}

// ----------------------------- Conversões -----------------------------------
int16_t normalizeAxis(float angleDeg, float thetaMax, int8_t sign) {
  long v = lroundf(sign * angleDeg / thetaMax * 1000.0f);
  if (v > 1000)  v = 1000;
  if (v < -1000) v = -1000;
  return (int16_t)v;
}

uint8_t xorChecksum(const char *s) {
  uint8_t x = 0;
  while (*s) x ^= (uint8_t)*s++;
  return x;
}

// ----------------------------- Mensagens ------------------------------------
void sendBoot() {
  Serial.printf("{\"boot\":\"JoyForce\",\"fw\":\"%s\",\"imu\":%s,\"addr\":\"0x%02X\",\"who\":\"0x%02X\",\"montagem\":\"%s\",\"ori\":[%d,%d,%d]}\n",
                FW_VERSION, imuOk ? "true" : "false", mpuAddr, whoAmI,
                imuOk ? mountName : "sensor nao encontrado",
                swapXY ? 1 : 0, signX, signY);
  if (!imuOk) {
    printI2cScan();
    Serial.println("{\"err\":\"MPU-6050 nao respondeu. Confira SDA=21, SCL=22, VCC=3V3, GND e a solda dos pinos\"}");
  }
}

void sendHello() {
  Serial.printf("{\"id\":\"%s\",\"fw\":\"%s\",\"fs\":%s,\"amax\":[%g,%g],\"imu\":%s,\"ori\":[%d,%d,%d]}\n",
                deviceId, FW_VERSION,
                HAS_FORCE_SENSOR ? "true" : "false",
                THETA_MAX_X, THETA_MAX_Y,
                imuOk ? "true" : "false",
                swapXY ? 1 : 0, signX, signY);
}

void sendSample() {
  // X = desvio lateral, Y = flexão-extensão (ERS, RF18).
  float angX = swapXY ? (pitchDeg - zeroPitch) : (rollDeg  - zeroRoll);
  float angY = swapXY ? (rollDeg  - zeroRoll)  : (pitchDeg - zeroPitch);
  int16_t x = normalizeAxis(angX, THETA_MAX_X, signX);
  int16_t y = normalizeAxis(angY, THETA_MAX_Y, signY);

  char body[96];
  snprintf(body, sizeof(body), "{\"t\":%lu,\"x\":%d,\"y\":%d,\"f\":null,",
           (unsigned long)millis(), x, y);
  Serial.printf("%s\"c\":\"%02X\"}\n", body, xorChecksum(body));
}

void handleCommand(const char *cmd) {
  if (strcasecmp(cmd, "HELLO") == 0) {
    sendHello();
    if (!imuOk) {
      Serial.println("{\"err\":\"sem sensor: amostras nao serao enviadas\"}");
      return;
    }
    streaming = true;
    nextSampleUs = micros();
  } else if (strcasecmp(cmd, "STOP") == 0) {
    streaming = false;
    Serial.println("{\"ack\":\"STOP\"}");
  } else if (strcasecmp(cmd, "ZERO") == 0) {
    zeroRoll = rollDeg;
    zeroPitch = pitchDeg;
    Serial.println("{\"ack\":\"ZERO\"}");
  } else if (strncasecmp(cmd, "ORI", 3) == 0 && (cmd[3] == ' ' || cmd[3] == '\0')) {
    if (!handleOrientationCommand(cmd + 3)) {
      Serial.println("{\"err\":\"use ORI s x y (s = 0 ou 1; x, y = 1 ou -1)\"}");
    }
  } else if (cmd[0] != '\0') {
    Serial.printf("{\"err\":\"comando desconhecido: %s\"}\n", cmd);
  }
}

void runCommandBuffer() {
  cmdBuf[cmdLen] = '\0';
  // remove espaços nas pontas
  char *start = cmdBuf;
  while (*start == ' ') start++;
  char *end = start + strlen(start);
  while (end > start && end[-1] == ' ') *--end = '\0';
  handleCommand(start);
  cmdLen = 0;
}

void readSerialCommands() {
  while (Serial.available()) {
    char ch = (char)Serial.read();
    lastCharMs = millis();
    if (ch == '\r' || ch == '\n') {
      if (cmdLen > 0) runCommandBuffer();
    } else if (cmdLen < sizeof(cmdBuf) - 1) {
      cmdBuf[cmdLen++] = ch;
    } else {
      cmdLen = 0;                          // linha longa demais: descarta
    }
  }
  // Monitor Serial em "No line ending": executa após um intervalo sem novos bytes.
  if (cmdLen > 0 && (millis() - lastCharMs) >= CMD_TIMEOUT_MS) runCommandBuffer();
}

// ----------------------------- Arduino --------------------------------------
void setup() {
  Serial.begin(SERIAL_BAUD);
  uint32_t t0 = millis();
  while (!Serial && (millis() - t0) < 2000) delay(10);   // placas com USB nativa
  delay(300);

  uint64_t mac = ESP.getEfuseMac();
  snprintf(deviceId, sizeof(deviceId), "JF-%04X", (unsigned)((mac >> 32) & 0xFFFF));

  loadOrientation();

  Wire.begin(PIN_SDA, PIN_SCL);
  Wire.setClock(100000);                   // 100 kHz: mais tolerante a fios e protoboard

  imuOk = mpuInit();
  if (imuOk) calibrate();                  // manter o dispositivo parado ~1 s
  sendBoot();

  lastImuUs = micros();
  nextImuUs = lastImuUs;
  nextSampleUs = lastImuUs;
  lastStatusMs = millis();
}

void loop() {
  readSerialCommands();

  uint32_t now = micros();

  if (imuOk && (int32_t)(now - nextImuUs) >= 0) {
    updateFilter();
    nextImuUs += IMU_PERIOD_US;
    if ((int32_t)(now - nextImuUs) > (int32_t)(10 * IMU_PERIOD_US)) nextImuUs = now;
  }

  if (streaming && (int32_t)(now - nextSampleUs) >= 0) {
    sendSample();
    nextSampleUs += SAMPLE_PERIOD_US;
    if ((int32_t)(now - nextSampleUs) > (int32_t)(5 * SAMPLE_PERIOD_US)) nextSampleUs = now;
  }

  if (!streaming && (millis() - lastStatusMs) >= STATUS_PERIOD_MS) {
    lastStatusMs = millis();
    Serial.printf("{\"status\":\"aguardando HELLO\",\"imu\":%s}\n", imuOk ? "true" : "false");
  }
}