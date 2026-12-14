/**
 * Porta serial que imita o firmware 1.2.0 do JoyForce
 * (hardware/firmware/joyforce_fw/joyforce_fw.ino) linha por linha: mesmo JSON,
 * mesma soma de verificação, mesmos comandos. Tem a forma de uma SerialPort do
 * Web Serial, então o adaptador a usa como usaria a porta do navegador.
 *
 * Só os testes usam este arquivo. As opções reproduzem situações que a placa e a
 * USB apresentam na prática: boot demorado ao abrir a porta, pacotes cortados,
 * linha corrompida, cabo puxado, placa reiniciada.
 */
import type { PortaSerial } from '@/lib/device/dispositivo-joyforce'

/** SAMPLE_PERIOD_US do firmware: 50 amostras por segundo. */
const PERIODO_AMOSTRA_MS = 20
/** STATUS_PERIOD_MS do firmware: avisa a cada 2 s que aguarda o HELLO. */
const PERIODO_STATUS_MS = 2000
/** Tamanho de cmdBuf no firmware: linha maior que isso é descartada. */
const LIMITE_DE_COMANDO = 31
const VERSAO = '1.2.0'

export type OpcoesDaPorta = {
  /**
   * Tempo até o firmware terminar o setup() e passar a atender. O padrão (2,4 s)
   * é uma estimativa pessimista, não uma medição: pelo código do firmware são
   * 300 ms de espera, 100 ms ao acordar o sensor e 500 leituras de ~2 ms para
   * calibrar o giroscópio, mais o tempo de reinício do ESP32.
   */
  atrasoBootMs?: number
  /** A placa já estava ligada e rodando: não reinicia ao abrir a porta. */
  jaIniciada?: boolean
  /** MPU-6050 desconectado: a placa responde ao HELLO, mas não envia amostras. */
  semSensor?: boolean
  /** ESP32 preso no bootloader: não atende a nada. */
  modoDeGravacao?: boolean
  /** Nenhum byte sai por esta porta. */
  muda?: boolean
  /** Sai texto por esta porta, mas não é um JoyForce. */
  estranha?: boolean
  /** Divide a saída em pacotes de no máximo N bytes, como a USB entrega. */
  bytesPorPacote?: number
  /** A cada N amostras, uma sai com a soma de verificação errada. */
  corromperACada?: number
  /** Confirma o HELLO e as amostras, mas nunca responde ao ZERO. */
  naoConfirmaZero?: boolean
  /** Depois de N amostras, o buffer de leitura estoura e o navegador troca o fluxo. */
  estouraBufferNaAmostra?: number
  /** Atraso do cabo ao entregar cada linha (tempo de latência da USB). */
  latenciaMs?: number
}

function xorChecksum(texto: string): number {
  let resultado = 0
  for (let indice = 0; indice < texto.length; indice += 1) resultado ^= texto.charCodeAt(indice)
  return resultado
}

/** Monta a linha de amostra exatamente como o sendSample() do firmware. */
function linhaDeAmostra(t: number, x: number, y: number): string {
  const corpo = `{"t":${t},"x":${x},"y":${y},"f":null,`
  return `${corpo}"c":"${xorChecksum(corpo).toString(16).toUpperCase().padStart(2, '0')}"}`
}

function limitar(valor: number): number {
  return Math.max(-1000, Math.min(1000, valor))
}

export class PortaJoyForceSimulada implements PortaSerial {
  readable: ReadableStream<Uint8Array> | null = null
  writable: WritableStream<Uint8Array> | null = null

  /** Comandos completos que chegaram pelo cabo, na ordem (atendidos ou não). */
  readonly comandos: string[] = []
  /** Quantas vezes a porta foi fechada. */
  fechamentos = 0
  /** Últimos sinais de controle enviados pela placa. */
  sinais: { dataTerminalReady: boolean; requestToSend: boolean } | null = null

  private readonly opcoes: OpcoesDaPorta
  private readonly id: string
  private readonly codificador = new TextEncoder()
  private readonly decodificador = new TextDecoder()

  /** Inclinação do aparelho em unidades. O teste é quem mexe (definirPosicao). */
  private posicao = { x: 0, y: 0 }
  /** Posição que o firmware trata como 0°: a do boot, ou a do último ZERO. */
  private zero = { x: 0, y: 0 }

  private pronto = false
  private transmitindo = false
  private relogioMs = 0
  private tAmostra = 0
  private amostrasEnviadas = 0
  private comandoPendente = ''
  private controlador: ReadableStreamDefaultController<Uint8Array> | null = null
  private cronometros = new Set<ReturnType<typeof setTimeout>>()
  private ciclos = new Set<ReturnType<typeof setInterval>>()

  constructor(opcoes: OpcoesDaPorta = {}) {
    this.opcoes = opcoes
    this.id = opcoes.estranha ? 'OUTRO' : 'JF-1A2B'
  }

  get totalDeAmostras(): number {
    return this.amostrasEnviadas
  }

  /** Mexe o aparelho: inclinação em unidades, sem ruído. */
  definirPosicao(x: number, y: number): void {
    this.posicao = { x, y }
  }

  /* --------------------------------------------------------- SerialPort */

  async open(): Promise<void> {
    if (this.readable !== null) throw new DOMException('The port is already open.', 'InvalidStateError')
    this.relogioMs = 0
    this.comandoPendente = ''
    this.criarFluxoDeLeitura()
    this.writable = new WritableStream<Uint8Array>({
      write: (pedaco) => this.receber(this.decodificador.decode(pedaco, { stream: true })),
    })
    this.ciclos.add(setInterval(() => {
      this.relogioMs += 1
    }, 1))
    if (this.opcoes.jaIniciada) this.pronto = true
    else this.agendarBoot()
  }

  async close(): Promise<void> {
    if (this.readable === null) throw new DOMException('The port is already closed.', 'InvalidStateError')
    this.limparTemporizadores()
    this.transmitindo = false
    this.pronto = false
    this.controlador = null
    this.readable = null
    this.writable = null
    this.fechamentos += 1
  }

  async setSignals(sinais: { dataTerminalReady: boolean; requestToSend: boolean }): Promise<void> {
    this.sinais = { ...sinais }
  }

  /* ---------------------------------------------------- situações reais */

  /** Tira o cabo do USB: o fluxo de leitura acaba e a porta deixa de existir. */
  desconectarCabo(): void {
    this.limparTemporizadores()
    this.transmitindo = false
    const controlador = this.controlador
    this.controlador = null
    this.readable = null
    this.writable = null
    try {
      controlador?.close()
    } catch {
      // Já fechado.
    }
  }

  /** Apertaram EN, ou a placa travou e voltou: ela reinicia com o cabo no lugar. */
  reiniciarPlaca(): void {
    this.pararAmostras()
    this.agendarBoot()
  }

  /* ------------------------------------------------------ imita o .ino */

  private criarFluxoDeLeitura(): void {
    this.controlador = null
    this.readable = new ReadableStream<Uint8Array>({
      start: (controlador) => {
        this.controlador = controlador
      },
    })
  }

  private agendarBoot(): void {
    this.pronto = false
    this.cronometros.add(setTimeout(() => this.iniciarFirmware(), this.opcoes.atrasoBootMs ?? 2400))
  }

  /** Fim do setup(): calibrate() guarda a posição atual como 0° e sendBoot() avisa. */
  private iniciarFirmware(): void {
    if (this.opcoes.muda) return
    if (this.opcoes.modoDeGravacao) {
      this.enviar('rst:0x1 (POWERON_RESET),boot:0x3 (DOWNLOAD_BOOT(UART0/UART1/SDIO_REI_REO_V2))')
      this.enviar('waiting for download')
      return
    }
    if (this.opcoes.estranha) {
      this.enviar('ATE0')
      this.ciclos.add(setInterval(() => this.enviar('OK'), 500))
      return
    }
    this.zero = { ...this.posicao }
    this.pronto = true
    this.enviar(
      `{"boot":"JoyForce","fw":"${VERSAO}","imu":${!this.opcoes.semSensor},"addr":"0x68","who":"0x68","montagem":"simulador","ori":[0,1,1]}`,
    )
    if (this.opcoes.semSensor) {
      this.enviar('{"err":"MPU-6050 nao respondeu. Confira SDA=21, SCL=22, VCC=3V3, GND e a solda dos pinos"}')
      return
    }
    // loop(): sem o HELLO, avisa a cada 2 s que está aguardando.
    this.ciclos.add(
      setInterval(() => {
        if (!this.transmitindo) this.enviar('{"status":"aguardando HELLO","imu":true}')
      }, PERIODO_STATUS_MS),
    )
  }

  /** readSerialCommands(): uma linha de texto por comando. */
  private receber(texto: string): void {
    this.comandoPendente += texto
    for (;;) {
      const fim = this.comandoPendente.search(/[\r\n]/)
      if (fim < 0) break
      const comando = this.comandoPendente.slice(0, fim)
      this.comandoPendente = this.comandoPendente.slice(fim + 1)
      this.atender(comando.trim())
    }
    if (this.comandoPendente.length > LIMITE_DE_COMANDO) this.comandoPendente = ''
  }

  /** handleCommand(). */
  private atender(comando: string): void {
    if (comando === '') return
    this.comandos.push(comando)
    // Enquanto a placa inicia, o que chega pelo cabo se perde.
    if (!this.pronto) return

    if (comando.toUpperCase() === 'HELLO') {
      this.enviar(
        `{"id":"${this.id}","fw":"${VERSAO}","fs":false,"amax":[45,45],"imu":${!this.opcoes.semSensor},"ori":[0,1,1]}`,
      )
      if (this.opcoes.semSensor) {
        this.enviar('{"err":"sem sensor: amostras nao serao enviadas"}')
        return
      }
      if (!this.transmitindo) {
        this.transmitindo = true
        this.ciclos.add(setInterval(() => this.enviarAmostra(), PERIODO_AMOSTRA_MS))
      }
      this.tAmostra = this.relogioMs
    } else if (comando.toUpperCase() === 'ZERO') {
      if (!this.opcoes.naoConfirmaZero) {
        this.zero = { ...this.posicao }
        this.enviar('{"ack":"ZERO"}')
      }
    } else if (comando.toUpperCase() === 'STOP') {
      this.pararAmostras()
      this.enviar('{"ack":"STOP"}')
    } else {
      this.enviar(`{"err":"comando desconhecido: ${comando}"}`)
    }
  }

  private pararAmostras(): void {
    this.transmitindo = false
    for (const ciclo of this.ciclos) clearInterval(ciclo)
    this.ciclos.clear()
    // O relógio (millis) segue rodando.
    this.ciclos.add(setInterval(() => {
      this.relogioMs += 1
    }, 1))
  }

  /** sendSample(): t vem de millis(); x é o desvio lateral e y a flexão-extensão. */
  private enviarAmostra(): void {
    this.tAmostra += PERIODO_AMOSTRA_MS
    this.amostrasEnviadas += 1
    const x = limitar(Math.round(this.posicao.x - this.zero.x))
    const y = limitar(Math.round(this.posicao.y - this.zero.y))
    let linha = linhaDeAmostra(this.tAmostra, x, y)
    if (this.opcoes.corromperACada !== undefined && this.amostrasEnviadas % this.opcoes.corromperACada === 0) {
      // O último dígito da soma troca depois que ela foi calculada.
      const ultimoDigito = linha.slice(-3, -2)
      linha = `${linha.slice(0, -3)}${ultimoDigito === '0' ? '1' : '0'}${linha.slice(-2)}`
    }
    this.enviar(linha)
    if (this.opcoes.estouraBufferNaAmostra === this.amostrasEnviadas) {
      // Buffer de leitura estourado: o navegador descarta o fluxo e cria outro.
      this.controlador?.error(new Error('Falha de leitura: buffer estourado.'))
      this.criarFluxoDeLeitura()
    }
  }

  /** Serial.println(): a USB pode cortar a linha em vários pacotes e atrasar a entrega. */
  private enviar(linha: string): void {
    const atraso = this.opcoes.latenciaMs ?? 0
    if (atraso === 0) {
      this.entregar(linha)
      return
    }
    this.cronometros.add(setTimeout(() => this.entregar(linha), atraso))
  }

  private entregar(linha: string): void {
    const controlador = this.controlador
    if (controlador === null) return
    const bytes = this.codificador.encode(`${linha}\n`)
    const tamanhoDoPacote = this.opcoes.bytesPorPacote
    if (tamanhoDoPacote === undefined) {
      controlador.enqueue(bytes)
      return
    }
    for (let inicio = 0; inicio < bytes.length; inicio += tamanhoDoPacote) {
      controlador.enqueue(bytes.slice(inicio, inicio + tamanhoDoPacote))
    }
  }

  private limparTemporizadores(): void {
    for (const cronometro of this.cronometros) clearTimeout(cronometro)
    for (const ciclo of this.ciclos) clearInterval(ciclo)
    this.cronometros.clear()
    this.ciclos.clear()
  }
}
