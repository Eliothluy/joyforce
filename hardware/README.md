# Hardware do JoyForce

Protótipo usado com o site: **ESP32 (DevKit v1 ou similar) + sensor MPU-6050**, ligado ao computador pela USB. O firmware mede a **inclinação** do dispositivo em dois eixos e envia 50 amostras por segundo; o site lê pela USB com Web Serial (Chrome ou Edge no computador).

## Ligações

| MPU-6050 | ESP32 |
|---|---|
| VCC | 3V3 |
| GND | GND |
| SDA | GPIO 21 |
| SCL | GPIO 22 |
| AD0 | GND (endereço 0x68; solto, o firmware procura em 0x69) |

Alimentação pela própria USB (5 V).

Foto do circuito montado (ESP32 à esquerda, MPU-6050 na protoboard menor à direita):

![Circuito JoyForce montado em duas protoboards: o ESP32 à esquerda, ligado por quatro jumpers ao módulo MPU-6050 à direita](circuito/9e02c226-7a9a-4ce9-a74a-bc6cf6f24f36.jpeg)

## Esta pasta e o site

`hardware/` é o registro do circuito e fica separada do site: o build do Next.js não lê nada daqui e o site não importa nada daqui. No outro sentido, nada aqui importa código do site. A comunicação entre os dois acontece por um único ponto:

| Caminho | Papel |
|---|---|
| `firmware/joyforce_fw/joyforce_fw.ino` | Firmware 1.2.0 que está no JoyForce. É a fonte da verdade do protocolo. |
| `ferramentas/*.html` | Bancada e jogo standalone, usados para testar o circuito. |
| `circuito/` | Foto do circuito montado. |

Quem fala com o dispositivo no site é a camada `src/lib/device/`: `protocolo-joyforce.ts` (entende as linhas do firmware) e `dispositivo-joyforce.ts` (abre a porta USB). O restante do site só enxerga a interface `Dispositivo`. Se o protocolo do firmware mudar, ajuste o firmware e o `protocolo-joyforce.ts` juntos.

## Gravar o firmware

1. Abra `firmware/joyforce_fw/joyforce_fw.ino` no Arduino IDE. O nome da pasta precisa ser igual ao do arquivo.
2. Placa: **ESP32 Dev Module**. Não é preciso instalar biblioteca: `Wire` e `Preferences` vêm com o pacote do ESP32.
3. Envie para a placa e **feche o Arduino IDE** antes de usar o site — enquanto o Monitor Serial estiver aberto, o navegador não consegue abrir a porta.

Ao ligar, deixe o dispositivo parado por cerca de 2 s: o firmware calibra o giroscópio e usa essa posição como 0°.

## Orientação do sensor (MPU em pé)

Com o MPU montado em pé dentro do rebatedor, o firmware não tem como saber sozinho qual eixo é "frente" e qual é "lado". A versão 1.2.0 guarda isso na memória do ESP32 (não se apaga ao desligar):

1. Abra `ferramentas/bancada-joyforce.html` no Chrome, clique em **Conectar** e depois em **Calibrar**.
2. Clique em **Ajustar orientação**:
   - incline para a frente e segure;
   - volte ao centro;
   - incline para a direita e segure.
3. A página grava o resultado no JoyForce. Vale para o site, em qualquer computador.

Só é preciso refazer se o sensor mudar de posição dentro do rebatedor.

## Ferramentas de bancada (sem o site)

Arquivos únicos, abrem com dois cliques no Chrome e não precisam de login nem banco:

- `ferramentas/bancada-joyforce.html` — conexão, calibração, ajuste de orientação, avaliação nas 4 direções e contagem de repetições, com registro das mensagens do dispositivo.
- `ferramentas/figuras-joyforce.html` — o jogo de formar figuras isolado, útil para testar o circuito.

As duas têm um **simulador** para testar sem o hardware.

## Protocolo (USB serial, 115200 baud, uma linha por mensagem)

| Navegador → dispositivo | Resposta |
|---|---|
| `HELLO` | `{"id":"JF-1A2B","fw":"1.2.0","fs":false,"amax":[45,45],"imu":true,"ori":[0,1,1]}` e, a cada 20 ms, `{"t":12345,"x":-312,"y":874,"f":null,"c":"5A"}` |
| `ZERO` | `{"ack":"ZERO"}` — a posição atual vira 0 nos dois eixos |
| `STOP` | `{"ack":"STOP"}` — para o envio de amostras |
| `ORI s x y` | `{"ack":"ORI","ori":[s,x,y]}` — grava a orientação (s = 1 troca os eixos; x, y = 1 ou −1) |

- `x` = desvio lateral e `y` = frente/trás, de −1000 a +1000 (±1000 = ±45°).
- `c` = XOR de todos os bytes da linha antes de `"c":"`, em hexadecimal.
- Linhas sem `t` (`boot`, `status`, `ack`, `err`) são informativas.

A leitura no site está em `src/lib/device/protocolo-joyforce.ts` e `src/lib/device/dispositivo-joyforce.ts`.

## Problemas comuns

| Sintoma | Causa provável |
|---|---|
| Nenhuma porta aparece na lista | Falta o driver do conversor USB (CP210x ou CH340) ou o cabo só carrega |
| "Não foi possível abrir a porta" | Arduino IDE ou outra aba está usando a porta |
| "O ESP32 ficou no modo de gravação" | Aperte o botão **EN/RST** da placa (não o BOOT) e conecte de novo |
| "sensor MPU-6050 não foi encontrado" | Confira SDA, SCL, VCC, GND e a solda |
| A bolinha vai para o lado errado | Faça o ajuste de orientação acima |
