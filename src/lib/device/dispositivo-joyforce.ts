/**
 * Adaptador do circuito real do JoyForce (ESP32 + MPU-6050) sobre Web Serial.
 *
 * É a única parte do site que fala com o navegador por USB. Implementa a porta
 * `Dispositivo` (ADR 0001, decisão 3), então a máquina de repetições e as telas
 * não sabem que existe uma porta serial por trás. O formato das linhas fica em
 * `protocolo-joyforce.ts`.
 *
 * Dois comportamentos do hardware guiam o desenho:
 * - abrir a porta reinicia o ESP32, que só atende comandos depois do boot
 *   (cerca de 2 s de calibração do giroscópio). Por isso o HELLO se repete até
 *   vir a resposta, e o prazo do RF-02 conta a partir da porta aberta — não do
 *   clique, que inclui o tempo da pessoa no seletor de porta do navegador;
 * - fechar a porta também reinicia a placa. Por isso, quando o prazo estoura, a
 *   porta fica aberta e a próxima tentativa aproveita a resposta que chegar.
 *   Pelo mesmo motivo a fonte atravessa as telas da sessão sem passar por
 *   `desconectar()` (ver `fonte-da-sessao.ts`).
 */
import { TIMEOUT_CONEXAO_MS } from '@/lib/domain/constantes'
import type { Direcao } from '@/lib/domain/contratos'
import { comLimiteDeTempo, ErroConexao } from './tipos'
import type { Amostra, Dispositivo, ParametrosExercicio } from './tipos'
import { criarDivisorDeLinhas, interpretarLinha, valorNaDirecao } from './protocolo-joyforce'
import type { AmostraJoyForce, InfoJoyForce } from './protocolo-joyforce'

/*
 * O TypeScript instalado não traz os tipos de Web Serial. Está definido aqui o
 * mínimo estrutural de que o adaptador precisa, conferido em tempo de execução
 * pelos guardas abaixo — sem `any` e sem `as` para calar erro.
 */

export type PortaSerial = {
  open(opcoes: { baudRate: number; bufferSize: number }): Promise<void>
  close(): Promise<void>
  readonly readable: ReadableStream<Uint8Array> | null
  readonly writable: WritableStream<Uint8Array> | null
  /** Existe nos navegadores com Web Serial; um simulador pode não ter. */
  setSignals?(sinais: { dataTerminalReady: boolean; requestToSend: boolean }): Promise<void>
}

export type EntradaSerial = {
  requestPort(): Promise<PortaSerial>
}

const BAUD_RATE = 115200
const TAMANHO_BUFFER = 8192
/** Intervalo de reenvio do HELLO enquanto a resposta não chega. */
const HELLO_REPETIR_MS = 1000
/** Tempo para o dispositivo confirmar um comando (ZERO). */
const ESPERA_ACK_MS = 1500

const CONEXAO_CANCELADA = 'A conexão com o JoyForce foi cancelada.'
const PORTA_FECHADA = 'A porta do JoyForce está fechada.'
const PORTA_CAIU = 'A conexão com o JoyForce foi interrompida.'
const SEM_SENSOR =
  'O JoyForce respondeu, mas o sensor MPU-6050 não foi encontrado. Confira os fios SDA (GPIO 21), SCL (GPIO 22) e a alimentação.'
const PERDEU_CABO = 'O cabo USB foi desconectado ou o JoyForce parou de responder.'
const PERDEU_REINICIO = 'O JoyForce foi reiniciado no meio do uso.'
/** Mensagem interna do prazo do RF-02; nunca chega à UI (vira um diagnóstico). */
const PRAZO_VENCIDO = `O prazo de ${TIMEOUT_CONEXAO_MS / 1000} s venceu.`

function ehEntradaSerial(valor: unknown): valor is EntradaSerial {
  return (
    typeof valor === 'object' &&
    valor !== null &&
    'requestPort' in valor &&
    typeof valor.requestPort === 'function'
  )
}

function entradaDoNavegador(): EntradaSerial | null {
  if (typeof navigator === 'undefined' || !('serial' in navigator)) return null
  return ehEntradaSerial(navigator.serial) ? navigator.serial : null
}

/**
 * O navegador oferece Web Serial? Só Chrome e Edge, no computador, em
 * `https://` ou `http://localhost`. Pode ser chamado no servidor (devolve false).
 */
export function serialDisponivel(): boolean {
  return entradaDoNavegador() !== null
}

/** Traduz a falha do navegador ao escolher ou abrir a porta para um texto que orienta. */
function traduzirFalhaDeAbertura(falha: unknown): string {
  if (falha instanceof Error) {
    if (falha.name === 'NotFoundError' || /No port selected/i.test(falha.message)) {
      return 'Nenhuma porta foi escolhida.'
    }
    if (falha.name === 'SecurityError' || falha.name === 'NotAllowedError') {
      return 'O navegador não permitiu acessar a porta serial. Clique de novo em Conectar dispositivo e autorize.'
    }
    if (falha.name === 'InvalidStateError' || falha.name === 'NetworkError' || /Failed to open/i.test(falha.message)) {
      return 'Não foi possível abrir a porta do JoyForce. Feche o Arduino IDE ou outras abas que estejam usando o dispositivo e tente de novo.'
    }
  }
  return 'Não foi possível abrir a porta do JoyForce.'
}

type EsperaDeAck = { resolver: () => void; rejeitar: (motivo: ErroConexao) => void }

export class DispositivoJoyForce implements Dispositivo {
  readonly nome = 'JoyForce real'

  private readonly direcao: Direcao
  /** Injetada pelos testes; no navegador é a `navigator.serial`. */
  private readonly entradaFornecida: EntradaSerial | undefined

  private porta: PortaSerial | null = null
  private leitor: ReadableStreamDefaultReader<Uint8Array> | null = null
  private lendo = false
  private fimDaLeitura: Promise<void> = Promise.resolve()
  private fechamento: Promise<void> | null = null
  /** Conexão em curso: chamadas simultâneas a `conectar()` compartilham a mesma. */
  private conexao: Promise<void> | null = null
  /** Muda a cada desconexão; um `conectar()` de antes fica inválido. */
  private geracao = 0
  private conectado = false

  private divisor = criarDivisorDeLinhas()
  /** Relógio do dispositivo no início do fluxo; as amostras saem relativos a ele. */
  private origemT: number | null = null
  private ultimoT: number | null = null

  // Diagnóstico de uma conexão que não respondeu a tempo.
  private bytesRecebidos = 0
  private viuBoot = false
  private textoSolto = ''

  private resolverHello: ((info: InfoJoyForce) => void) | null = null
  private rejeitarHello: ((motivo: ErroConexao) => void) | null = null
  private cronHello: ReturnType<typeof setInterval> | null = null
  private acksPendentes = new Map<string, EsperaDeAck>()

  private observadores = new Set<(amostra: Amostra) => void>()
  private observadoresDeInclinacao = new Set<(inclinacao: AmostraJoyForce) => void>()
  private observadoresDePerda = new Set<(motivo: string) => void>()

  constructor({ direcao, entrada }: { direcao: Direcao; entrada?: EntradaSerial }) {
    this.direcao = direcao
    this.entradaFornecida = entrada
  }

  /**
   * Abre a porta (se ainda não estiver aberta) e espera a identificação do
   * dispositivo. Chamar de dentro de um clique: o navegador só mostra o
   * seletor de porta com um gesto da pessoa.
   */
  conectar(): Promise<void> {
    if (this.conexao !== null) return this.conexao
    this.conexao = this.conectarDeFato().finally(() => {
      this.conexao = null
    })
    return this.conexao
  }

  async desconectar(): Promise<void> {
    this.conectado = false
    this.abortarHandshake(new ErroConexao(CONEXAO_CANCELADA))
    this.rejeitarAcks(new ErroConexao(PORTA_CAIU))
    await this.fecharPorta()
  }

  emAmostra(aoReceberAmostra: (amostra: Amostra) => void): () => void {
    this.observadores.add(aoReceberAmostra)
    return () => {
      this.observadores.delete(aoReceberAmostra)
    }
  }

  /**
   * Inclinação nos dois eixos, para o jogo de formar figuras: x = lado
   * (+ direita), y = frente (+ frente), em unidades de −1000 a +1000, com o
   * mesmo relógio `t` das amostras.
   */
  emInclinacao(aoReceber: (inclinacao: AmostraJoyForce) => void): () => void {
    this.observadoresDeInclinacao.add(aoReceber)
    return () => {
      this.observadoresDeInclinacao.delete(aoReceber)
    }
  }

  emPerdaDeConexao(aviso: (motivo: string) => void): () => void {
    this.observadoresDePerda.add(aviso)
    return () => {
      this.observadoresDePerda.delete(aviso)
    }
  }

  /** Pede ao firmware para usar a posição atual como 0° nos dois eixos (comando ZERO). */
  async fixarReferencia(): Promise<void> {
    if (!this.conectado) throw new ErroConexao('Conecte o JoyForce antes de calibrar.')
    const confirmacao = this.aguardarAck('ZERO')
    try {
      await this.enviar('ZERO')
      await confirmacao
    } catch (falha) {
      // Se a escrita falhou, a espera continuaria pendente até o próprio prazo.
      this.acksPendentes.delete('ZERO')
      void confirmacao.catch(() => undefined)
      throw falha
    }
  }

  iniciarExercicio(_parametros: ParametrosExercicio): void {
    // O hardware produz o próprio sinal; aqui só recomeça o relógio `t`, para
    // que as repetições comecem do zero.
    this.origemT = this.ultimoT
  }

  parar(): void {
    // Nada a parar no dispositivo: o sinal continua chegando e o gráfico segue
    // mostrando que o aparelho está vivo. A tela apenas deixa de interpretá-lo.
  }

  /* ------------------------------------------------------------- conexão */

  private async conectarDeFato(): Promise<void> {
    const geracao = this.geracao
    if (this.fechamento !== null) await this.fechamento
    if (geracao !== this.geracao) throw new ErroConexao(CONEXAO_CANCELADA)

    if (this.porta === null) {
      const porta = await this.abrirPorta()
      if (geracao !== this.geracao) {
        // Desconectaram enquanto o seletor de porta estava aberto.
        await porta.close().catch(() => undefined)
        throw new ErroConexao(CONEXAO_CANCELADA)
      }
      this.porta = porta
      this.lendo = true
      this.fimDaLeitura = this.lerAteOFim(porta)
    }
    if (this.conectado) return

    this.bytesRecebidos = 0
    this.viuBoot = false
    this.textoSolto = ''

    let info: InfoJoyForce
    try {
      info = await comLimiteDeTempo(this.fazerHandshake(), PRAZO_VENCIDO)
    } catch (falha) {
      if (falha instanceof ErroConexao && falha.message === PRAZO_VENCIDO) {
        // A porta fica aberta de propósito: fechá-la reiniciaria a placa, e a
        // resposta pode estar a caminho.
        throw new ErroConexao(this.motivoSemResposta())
      }
      throw falha
    } finally {
      this.desmontarHandshake()
    }
    if (!info.temSensor) throw new ErroConexao(SEM_SENSOR)
  }

  /** Escolhe e abre a porta. Fica fora do prazo do RF-02: o seletor é tempo da pessoa. */
  private async abrirPorta(): Promise<PortaSerial> {
    const entrada = this.entradaFornecida ?? entradaDoNavegador()
    if (!entrada) {
      throw new ErroConexao('Este navegador não acessa dispositivos seriais. Use o Chrome ou o Edge no computador.')
    }
    try {
      const porta = await entrada.requestPort()
      await porta.open({ baudRate: BAUD_RATE, bufferSize: TAMANHO_BUFFER })
      // Deixa EN e IO0 do ESP32 soltos (modo normal), como na bancada.
      if (porta.setSignals !== undefined) {
        await porta.setSignals({ dataTerminalReady: false, requestToSend: false }).catch(() => undefined)
      }
      return porta
    } catch (falha) {
      throw new ErroConexao(traduzirFalhaDeAbertura(falha))
    }
  }

  /**
   * Manda HELLO até o dispositivo se identificar. O primeiro pode se perder
   * enquanto a placa ainda inicia; por isso ele se repete e é reenviado quando
   * a linha de boot chega (ver `processarLinha`).
   */
  private fazerHandshake(): Promise<InfoJoyForce> {
    return new Promise<InfoJoyForce>((resolver, rejeitar) => {
      this.resolverHello = resolver
      this.rejeitarHello = rejeitar
      // `enviar` já diz o que aconteceu (porta fechada, queda); o resto é queda.
      const aoFalhar = (falha: unknown) =>
        this.abortarHandshake(falha instanceof ErroConexao ? falha : new ErroConexao(PORTA_CAIU))
      this.cronHello = setInterval(() => {
        void this.enviar('HELLO').catch(aoFalhar)
      }, HELLO_REPETIR_MS)
      void this.enviar('HELLO').catch(aoFalhar)
    })
  }

  private desmontarHandshake(): { resolver?: (info: InfoJoyForce) => void; rejeitar?: (motivo: ErroConexao) => void } {
    if (this.cronHello !== null) {
      clearInterval(this.cronHello)
      this.cronHello = null
    }
    const pendentes = { resolver: this.resolverHello ?? undefined, rejeitar: this.rejeitarHello ?? undefined }
    this.resolverHello = null
    this.rejeitarHello = null
    return pendentes
  }

  private abortarHandshake(motivo: ErroConexao): void {
    this.desmontarHandshake().rejeitar?.(motivo)
  }

  private receberHello(info: InfoJoyForce): void {
    // Conecta na primeira resposta com sensor. Se ela chegou depois do prazo,
    // a porta já ficou aberta e a próxima tentativa conecta na hora.
    if (info.temSensor && !this.conectado) {
      this.conectado = true
      this.origemT = null
    }
    this.desmontarHandshake().resolver?.(info)
  }

  /** Explica por que o dispositivo não se identificou a tempo. */
  private motivoSemResposta(): string {
    if (/waiting for download/i.test(this.textoSolto)) {
      return 'O ESP32 ficou no modo de gravação. Aperte o botão EN (ou RST) da placa, sem soltar o BOOT, e conecte de novo.'
    }
    if (this.viuBoot) {
      return `O JoyForce demorou mais do que ${TIMEOUT_CONEXAO_MS / 1000} s para ficar pronto. Clique de novo em Conectar dispositivo.`
    }
    if (this.bytesRecebidos === 0) {
      return 'Nenhum dado chegou por esta porta. Se for a do JoyForce, feche outras abas ou o Arduino IDE que estejam usando o dispositivo e conecte de novo; senão, escolha outra porta.'
    }
    return 'Esta porta respondeu, mas não como um JoyForce. Confira se o firmware JoyForce está gravado na placa ou escolha outra porta.'
  }

  /* ------------------------------------------------------------- leitura */

  private async lerAteOFim(porta: PortaSerial): Promise<void> {
    const decodificador = new TextDecoder()
    let fluxoAnterior: ReadableStream<Uint8Array> | null = null
    // O navegador troca o fluxo de leitura quando a porta erra (ex.: buffer
    // estourado); cada volta do laço lê de um fluxo.
    while (this.lendo && porta.readable !== null) {
      if (porta.readable === fluxoAnterior) break // o mesmo fluxo terminou de novo: a porta caiu
      fluxoAnterior = porta.readable
      const leitor = porta.readable.getReader()
      this.leitor = leitor
      try {
        for (;;) {
          const { value, done } = await leitor.read()
          if (done) break
          this.bytesRecebidos += value.byteLength
          this.processarTexto(decodificador.decode(value, { stream: true }))
        }
      } catch {
        // Erro de leitura: o teste do laço decide — ou há um fluxo novo, ou a porta sumiu.
      } finally {
        leitor.releaseLock()
        if (this.leitor === leitor) this.leitor = null
      }
    }
    if (this.lendo) this.perderConexao(PERDEU_CABO)
  }

  private processarTexto(texto: string): void {
    for (const linha of this.divisor.push(texto)) this.processarLinha(linha)
  }

  private processarLinha(linha: string): void {
    if (!this.lendo) return // a porta está fechando: o que ainda chegar é ignorado
    const mensagem = interpretarLinha(linha)
    if (mensagem === null) return

    switch (mensagem.tipo) {
      case 'amostra':
        this.emitirAmostra(mensagem)
        return
      case 'hello':
        this.receberHello(mensagem)
        return
      case 'boot':
        this.viuBoot = true
        if (this.conectado) this.perderConexao(PERDEU_REINICIO)
        else void this.enviar('HELLO').catch(() => undefined)
        return
      case 'ack':
        this.resolverAck(mensagem.comando)
        return
      case 'invalida':
        if (mensagem.motivo === 'ilegivel') this.textoSolto = `${this.textoSolto}\n${mensagem.texto}`.slice(-600)
        return
      default:
        return // 'erro' e 'informativa' não pedem ação
    }
  }

  private emitirAmostra({ t, x, y }: AmostraJoyForce): void {
    this.ultimoT = t
    // Sem origem, ou com o relógio do dispositivo recomeçado (a placa reiniciou).
    if (this.origemT === null || t < this.origemT) this.origemT = t
    const amostra: Amostra = { t: t - this.origemT, valor: valorNaDirecao(x, y, this.direcao) }
    for (const observador of this.observadores) observador(amostra)
    if (this.observadoresDeInclinacao.size > 0) {
      const inclinacao: AmostraJoyForce = { t: amostra.t, x, y }
      for (const observador of this.observadoresDeInclinacao) observador(inclinacao)
    }
  }

  /* ---------------------------------------------------------- comandos */

  private async enviar(comando: string): Promise<void> {
    const gravador = this.porta?.writable?.getWriter()
    if (gravador === undefined) throw new ErroConexao(PORTA_FECHADA)
    try {
      await gravador.write(new TextEncoder().encode(`${comando}\n`))
    } catch {
      throw new ErroConexao(PORTA_CAIU)
    } finally {
      gravador.releaseLock()
    }
  }

  private aguardarAck(comando: string): Promise<void> {
    return new Promise<void>((resolver, rejeitar) => {
      const cron = setTimeout(() => {
        this.acksPendentes.delete(comando)
        rejeitar(new ErroConexao(`O JoyForce não confirmou o comando ${comando} a tempo.`))
      }, ESPERA_ACK_MS)
      this.acksPendentes.set(comando, {
        resolver: () => {
          clearTimeout(cron)
          resolver()
        },
        rejeitar: (motivo) => {
          clearTimeout(cron)
          rejeitar(motivo)
        },
      })
    })
  }

  private resolverAck(comando: string): void {
    const pendente = this.acksPendentes.get(comando)
    if (pendente === undefined) return // confirmação de comando que não pedimos
    this.acksPendentes.delete(comando)
    pendente.resolver()
  }

  private rejeitarAcks(motivo: ErroConexao): void {
    const pendentes = [...this.acksPendentes.values()]
    this.acksPendentes.clear()
    for (const pendente of pendentes) pendente.rejeitar(motivo)
  }

  /* ------------------------------------------------------- perda e fecho */

  /** O dispositivo sumiu sem pedido: avisa quem está usando e fecha a porta. */
  private perderConexao(motivo: string): void {
    this.conectado = false
    this.abortarHandshake(new ErroConexao(motivo))
    this.rejeitarAcks(new ErroConexao(motivo))
    void this.fecharPorta()
    for (const aviso of this.observadoresDePerda) aviso(motivo)
  }

  private fecharPorta(): Promise<void> {
    if (this.fechamento !== null) return this.fechamento
    this.fechamento = this.fecharPortaDeFato().finally(() => {
      this.fechamento = null
    })
    return this.fechamento
  }

  private async fecharPortaDeFato(): Promise<void> {
    this.geracao += 1
    this.lendo = false
    const porta = this.porta
    this.porta = null
    if (porta === null) return
    try {
      await this.leitor?.cancel()
    } catch {
      // A porta já caiu.
    }
    // O leitor precisa soltar a trava antes de a porta poder fechar.
    await this.fimDaLeitura
    try {
      await porta.close()
    } catch {
      // Fechada pelo sistema (cabo puxado).
    }
  }
}
