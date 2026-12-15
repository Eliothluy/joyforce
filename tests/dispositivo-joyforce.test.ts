import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DispositivoJoyForce, serialDisponivel } from '@/lib/device/dispositivo-joyforce'
import type { EntradaSerial, PortaSerial } from '@/lib/device/dispositivo-joyforce'
import { ErroConexao } from '@/lib/device/tipos'
import type { Amostra, ParametrosExercicio } from '@/lib/device/tipos'
import { PortaJoyForceSimulada } from './apoio/porta-joyforce-simulada'
import type { OpcoesDaPorta } from './apoio/porta-joyforce-simulada'

const PARAMETROS: ParametrosExercicio = {
  zonaNeutraMin: -30,
  zonaNeutraMax: 30,
  limiar: 120,
  tempoMaxMs: 10_000,
}

const PRAZO_DO_RF02_MS = 3_000
const MENSAGEM_DE_CABO = 'O cabo USB foi desconectado ou o JoyForce parou de responder.'

/** Liga o adaptador a uma "USB" que entrega uma porta simulada a cada pedido. */
function montar(opcoes: OpcoesDaPorta = {}, direcao: 'FRENTE' | 'DIREITA' = 'FRENTE') {
  const portas: PortaJoyForceSimulada[] = []
  const requestPort = vi.fn(async (): Promise<PortaSerial> => {
    const porta = new PortaJoyForceSimulada(opcoes)
    portas.push(porta)
    return porta
  })
  const dispositivo = new DispositivoJoyForce({ direcao, entrada: { requestPort } })
  const amostras: Amostra[] = []
  dispositivo.emAmostra((amostra) => amostras.push(amostra))
  const avisosDePerda: string[] = []
  dispositivo.emPerdaDeConexao((motivo) => avisosDePerda.push(motivo))
  return { dispositivo, portas, requestPort, amostras, avisosDePerda }
}

/** Liga o adaptador a um pedido de porta que sempre falha do jeito dado. */
function montarComFalhaAoPedir(falha: unknown) {
  const requestPort = vi.fn(async (): Promise<PortaSerial> => {
    throw falha
  })
  return new DispositivoJoyForce({ direcao: 'FRENTE', entrada: { requestPort } })
}

const avancar = (ms: number) => vi.advanceTimersByTimeAsync(ms)

/** Conecta com a placa já rodando e deixa um tempo de amostras correr. */
async function conectarComPlacaPronta(dispositivo: DispositivoJoyForce, tempoMs: number) {
  const conexao = dispositivo.conectar()
  await avancar(tempoMs)
  await expect(conexao).resolves.toBeUndefined()
}

/** Registra como a tentativa de conexão terminou, sem avançar o relógio. */
function acompanhar(promessa: Promise<void>): { situacao: string } {
  const estado = { situacao: 'pendente' }
  void promessa.then(
    () => {
      estado.situacao = 'conectou'
    },
    (falha: ErroConexao) => {
      estado.situacao = falha.message
    },
  )
  return estado
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('RF-02 — confirmação da conexão com o JoyForce real', () => {
  it('conecta quando a placa responde a tempo, mesmo reiniciando ao abrir a porta', async () => {
    // Abrir a porta reinicia o ESP32; ele só atende depois do setup()
    // (aqui com o atraso pessimista de 2,4 s da porta simulada).
    const { dispositivo, portas, requestPort, amostras } = montar({ atrasoBootMs: 2400 })

    const estado = acompanhar(dispositivo.conectar())
    await avancar(2399)
    expect(estado.situacao).toBe('pendente')

    await avancar(10)
    expect(estado.situacao).toBe('conectou')

    expect(requestPort).toHaveBeenCalledTimes(1)
    // Os HELLOs de 0, 1 s e 2 s se perdem no boot; o da linha de boot é atendido.
    expect(portas[0]?.comandos).toEqual(['HELLO', 'HELLO', 'HELLO', 'HELLO'])
    // EN e IO0 ficam soltos, como na bancada do circuito.
    expect(portas[0]?.sinais).toEqual({ dataTerminalReady: false, requestToSend: false })
    expect(portas[0]?.fechamentos).toBe(0)
    expect(amostras).toHaveLength(0)
    await avancar(100)
    expect(amostras.length).toBeGreaterThan(0)
  })

  it('conecta na hora quando a placa já estava rodando', async () => {
    const { dispositivo, portas, amostras } = montar({ jaIniciada: true })

    await conectarComPlacaPronta(dispositivo, 120)

    expect(portas[0]?.comandos).toEqual(['HELLO'])
    expect(amostras[0]).toEqual({ t: 0, valor: 0 })
    // 50 Hz: uma amostra a cada 20 ms, sem buraco.
    for (let indice = 1; indice < amostras.length; indice += 1) {
      expect((amostras[indice]?.t ?? 0) - (amostras[indice - 1]?.t ?? 0)).toBe(20)
    }
  })

  it('mostra Desconectado quando a placa não responde em 3,0 s (HU-02/CA2)', async () => {
    const { dispositivo, portas, requestPort } = montar({ muda: true })

    const estado = acompanhar(dispositivo.conectar())
    await avancar(PRAZO_DO_RF02_MS - 1)
    expect(estado.situacao).toBe('pendente')

    await avancar(1)
    expect(estado.situacao).toContain('Nenhum dado chegou')
    // Fechar a porta reiniciaria a placa: ela fica aberta para a próxima tentativa.
    expect(portas[0]?.fechamentos).toBe(0)
    expect(requestPort).toHaveBeenCalledTimes(1)
  })

  it('aproveita a resposta que chega depois do prazo: a tentativa seguinte conecta sem reabrir a porta', async () => {
    // A linha de boot chega em ~2,99 s, ainda no prazo; a resposta ao HELLO só em ~3,09 s.
    const { dispositivo, portas, requestPort, amostras } = montar({ atrasoBootMs: 2890, latenciaMs: 100 })

    const estado = acompanhar(dispositivo.conectar())
    await avancar(PRAZO_DO_RF02_MS)
    expect(estado.situacao).toContain('demorou mais do que 3 s')
    expect(portas[0]?.fechamentos).toBe(0)

    await avancar(200)
    expect(amostras.length).toBeGreaterThan(0)
    await expect(dispositivo.conectar()).resolves.toBeUndefined()
    expect(requestPort).toHaveBeenCalledTimes(1)
    expect(portas[0]?.fechamentos).toBe(0)
  })

  it('explica quando o ESP32 ficou no modo de gravação', async () => {
    const { dispositivo } = montar({ modoDeGravacao: true })

    const estado = acompanhar(dispositivo.conectar())
    await avancar(PRAZO_DO_RF02_MS)

    expect(estado.situacao).toContain('modo de gravação')
  })

  it('explica quando a porta responde, mas não é de um JoyForce', async () => {
    const { dispositivo } = montar({ estranha: true })

    const estado = acompanhar(dispositivo.conectar())
    await avancar(PRAZO_DO_RF02_MS)

    expect(estado.situacao).toContain('não como um JoyForce')
  })

  it('não conecta quando o sensor MPU-6050 não responde', async () => {
    const { dispositivo, amostras } = montar({ jaIniciada: true, semSensor: true })

    await expect(dispositivo.conectar()).rejects.toThrow('sensor MPU-6050 não foi encontrado')
    await avancar(200)
    expect(amostras).toHaveLength(0)
    // Uma nova tentativa dá no mesmo: não há o que ler.
    await expect(dispositivo.conectar()).rejects.toThrow('sensor MPU-6050 não foi encontrado')
  })

  it('compartilha a mesma tentativa entre chamadas simultâneas a conectar()', async () => {
    const { dispositivo, requestPort } = montar({ jaIniciada: true })

    const primeira = dispositivo.conectar()
    expect(dispositivo.conectar()).toBe(primeira)
    await avancar(50)
    await expect(primeira).resolves.toBeUndefined()

    // Já conectado: não pede a porta de novo.
    await expect(dispositivo.conectar()).resolves.toBeUndefined()
    expect(requestPort).toHaveBeenCalledTimes(1)
  })
})

describe('falhas ao escolher ou abrir a porta', () => {
  const casos = [
    { falha: new DOMException('No port selected.', 'NotFoundError'), mensagem: 'Nenhuma porta foi escolhida.' },
    {
      falha: new DOMException('Failed to open serial port.', 'NetworkError'),
      mensagem: 'Não foi possível abrir a porta do JoyForce.',
    },
    {
      falha: new DOMException('The port is already open.', 'InvalidStateError'),
      mensagem: 'Não foi possível abrir a porta do JoyForce.',
    },
    {
      falha: new DOMException('Permission denied.', 'SecurityError'),
      mensagem: 'O navegador não permitiu acessar a porta serial.',
    },
    {
      falha: new DOMException('Must be handling a user gesture to show a permission request.', 'NotAllowedError'),
      mensagem: 'O navegador não permitiu acessar a porta serial.',
    },
    { falha: new Error('algo que o navegador não descreveu'), mensagem: 'Não foi possível abrir a porta do JoyForce.' },
    { falha: 'nem é um objeto de erro', mensagem: 'Não foi possível abrir a porta do JoyForce.' },
  ]

  it.each(casos)('traduz a falha "$mensagem" para um texto que orienta', async ({ falha, mensagem }) => {
    const dispositivo = montarComFalhaAoPedir(falha)
    await expect(dispositivo.conectar()).rejects.toThrow(mensagem)
  })

  it('traduz a falha quando a porta não abre, mesmo sem controle de sinais', async () => {
    const fechar = vi.fn(async () => undefined)
    const entrada: EntradaSerial = {
      requestPort: async () => ({
        open: async () => {
          throw new DOMException('Failed to open serial port.', 'NetworkError')
        },
        close: fechar,
        readable: null,
        writable: null,
      }),
    }
    const dispositivo = new DispositivoJoyForce({ direcao: 'FRENTE', entrada })

    await expect(dispositivo.conectar()).rejects.toThrow('Não foi possível abrir a porta do JoyForce.')
    expect(fechar).not.toHaveBeenCalled()
  })

  it('avisa quando o navegador não tem Web Serial', async () => {
    expect(serialDisponivel()).toBe(false) // quem roda os testes não tem navigator.serial
    const dispositivo = new DispositivoJoyForce({ direcao: 'FRENTE' })

    await expect(dispositivo.conectar()).rejects.toThrow('Este navegador não acessa dispositivos seriais')
  })
})

describe('leitura das amostras', () => {
  it('remonta as amostras que a USB corta no meio da linha', async () => {
    const { dispositivo, portas, amostras } = montar({ jaIniciada: true, bytesPorPacote: 7 })
    const conexao = dispositivo.conectar()
    await avancar(60)
    await conexao
    portas[0]?.definirPosicao(0, 205)
    await avancar(300)

    expect(amostras.length).toBeGreaterThan(10)
    expect(amostras.slice(-5).map((amostra) => amostra.valor)).toEqual([205, 205, 205, 205, 205])
  })

  it('descarta a amostra corrompida e segue com as outras', async () => {
    const { dispositivo, portas, amostras } = montar({ jaIniciada: true, corromperACada: 3 })

    await conectarComPlacaPronta(dispositivo, 620)

    const enviadas = portas[0]?.totalDeAmostras ?? 0
    expect(enviadas).toBeGreaterThan(12)
    expect(amostras).toHaveLength(enviadas - Math.floor(enviadas / 3))
  })

  it('usa o eixo da direção do exercício', async () => {
    const { dispositivo, portas, amostras } = montar({ jaIniciada: true }, 'DIREITA')
    const conexao = dispositivo.conectar()
    await avancar(60)
    await conexao
    portas[0]?.definirPosicao(180, -90)
    await avancar(60)

    expect(amostras.at(-1)?.valor).toBe(180)
  })

  it('entrega a inclinação nos dois eixos para o jogo de figuras', async () => {
    const { dispositivo, portas } = montar({ jaIniciada: true })
    const inclinacoes: { t: number; x: number; y: number }[] = []
    const cancelar = dispositivo.emInclinacao((inclinacao) => inclinacoes.push(inclinacao))
    const conexao = dispositivo.conectar()
    await avancar(60)
    await conexao
    portas[0]?.definirPosicao(-180, 420)
    await avancar(60)
    expect(inclinacoes.at(-1)).toMatchObject({ x: -180, y: 420 })

    cancelar()
    const quantas = inclinacoes.length
    await avancar(100)
    expect(inclinacoes).toHaveLength(quantas)
  })

  it('recomeça o relógio t ao iniciar o exercício', async () => {
    const { dispositivo, amostras } = montar({ jaIniciada: true })
    await conectarComPlacaPronta(dispositivo, 320)
    expect(amostras.at(-1)?.t ?? 0).toBeGreaterThan(280)
    const ateAqui = amostras.length

    dispositivo.iniciarExercicio(PARAMETROS)
    await avancar(60)

    const primeiras = amostras.slice(ateAqui)
    expect(primeiras.length).toBeGreaterThan(0)
    expect(primeiras[0]?.t).toBeGreaterThan(0)
    expect(primeiras[0]?.t).toBeLessThanOrEqual(20)
  })

  it('mantém o sinal ao pausar: quem para de interpretar é a tela', async () => {
    const { dispositivo, amostras } = montar({ jaIniciada: true })
    await conectarComPlacaPronta(dispositivo, 100)

    dispositivo.parar()
    const antes = amostras.length
    await avancar(100)
    expect(amostras.length).toBeGreaterThan(antes)
  })

  it('a escuta de amostras pode ser cancelada sem afetar as outras', async () => {
    const { dispositivo } = montar({ jaIniciada: true })
    const daTela: Amostra[] = []
    const deOutro: Amostra[] = []
    const cancelar = dispositivo.emAmostra((amostra) => daTela.push(amostra))
    dispositivo.emAmostra((amostra) => deOutro.push(amostra))
    await conectarComPlacaPronta(dispositivo, 100)
    expect(daTela.length).toBeGreaterThan(0)

    cancelar()
    const ateAqui = daTela.length
    await avancar(100)

    expect(daTela).toHaveLength(ateAqui)
    expect(deOutro.length).toBeGreaterThan(0)
  })

  it('segue lendo quando o buffer estoura e o navegador troca o fluxo', async () => {
    const { dispositivo, amostras, avisosDePerda } = montar({ jaIniciada: true, estouraBufferNaAmostra: 5 })

    await conectarComPlacaPronta(dispositivo, 400)

    expect(amostras.length).toBeGreaterThan(10)
    expect(avisosDePerda).toHaveLength(0)
  })

  it('ignora a confirmação de um comando que não pediu', async () => {
    const codificador = new TextEncoder()
    const leitores: ReadableStreamDefaultController<Uint8Array>[] = []
    const porta: PortaSerial = {
      open: async () => undefined,
      close: async () => undefined,
      readable: new ReadableStream<Uint8Array>({
        start: (controlador) => {
          leitores.push(controlador)
        },
      }),
      writable: new WritableStream<Uint8Array>({
        write: (pedaco) => {
          if (new TextDecoder().decode(pedaco).trim() === 'HELLO') {
            leitores[0]?.enqueue(
              codificador.encode('{"ack":"STOP"}\n{"id":"JF-TESTE","fw":"1.2.0","imu":true}\n'),
            )
          }
        },
      }),
    }
    const dispositivo = new DispositivoJoyForce({ direcao: 'FRENTE', entrada: { requestPort: async () => porta } })

    await expect(dispositivo.conectar()).resolves.toBeUndefined()
    await dispositivo.desconectar()
  })
})

describe('posição de referência (comando ZERO)', () => {
  it('usa a posição atual como zero antes da janela de calibração', async () => {
    const { dispositivo, portas, amostras } = montar({ atrasoBootMs: 60 })
    const conexao = dispositivo.conectar()
    await avancar(1)
    portas[0]?.definirPosicao(300, -150) // a placa ligou inclinada na mão de alguém
    await avancar(100)
    await conexao

    portas[0]?.definirPosicao(0, 0) // e foi posta em repouso sobre a mesa
    await avancar(60)
    // Sem a referência, o repouso leria 150 unidades fora do zero.
    expect(amostras.at(-1)?.valor).toBe(150)

    await expect(dispositivo.fixarReferencia()).resolves.toBeUndefined()
    expect(portas[0]?.comandos.at(-1)).toBe('ZERO')

    const ateAqui = amostras.length
    await avancar(60)
    const seguintes = amostras.slice(ateAqui)
    expect(seguintes.length).toBeGreaterThan(0)
    expect(seguintes.every((amostra) => amostra.valor === 0)).toBe(true)
  })

  it('falha quando a placa não confirma o ZERO a tempo', async () => {
    const { dispositivo } = montar({ jaIniciada: true, naoConfirmaZero: true })
    await conectarComPlacaPronta(dispositivo, 60)

    // A expectativa vai antes de avançar o relógio: a rejeição acontece durante a espera.
    const verificacao = expect(dispositivo.fixarReferencia()).rejects.toThrow('não confirmou o comando ZERO')
    await avancar(1500)
    await verificacao
  })

  it('ZERO em curso quando o cabo é puxado: a espera termina com erro, não fica presa', async () => {
    const { dispositivo, portas, avisosDePerda } = montar({ jaIniciada: true, naoConfirmaZero: true })
    await conectarComPlacaPronta(dispositivo, 60)

    const verificacao = expect(dispositivo.fixarReferencia()).rejects.toThrow(MENSAGEM_DE_CABO)
    portas[0]?.desconectarCabo()
    await avancar(20)
    await verificacao
    expect(avisosDePerda).toEqual([MENSAGEM_DE_CABO])
  })

  it('não fixa a referência sem estar conectado', async () => {
    const { dispositivo } = montar({ muda: true })

    await expect(dispositivo.fixarReferencia()).rejects.toThrow('Conecte o JoyForce antes de calibrar')
  })
})

describe('quando o dispositivo some no meio do uso', () => {
  it('cabo puxado: avisa, libera a porta e a conexão seguinte pede a porta de novo', async () => {
    const { dispositivo, portas, requestPort, avisosDePerda } = montar({ jaIniciada: true })
    await conectarComPlacaPronta(dispositivo, 100)

    portas[0]?.desconectarCabo()
    await avancar(20)

    expect(avisosDePerda).toEqual([MENSAGEM_DE_CABO])

    // A porta que caiu não vale mais: a conexão seguinte passa pelo seletor de novo.
    const reconexao = dispositivo.conectar()
    await avancar(120)
    await expect(reconexao).resolves.toBeUndefined()
    expect(requestPort).toHaveBeenCalledTimes(2)
    expect(portas).toHaveLength(2)
  })

  it('placa reiniciada: avisa e não tenta retomar sozinho', async () => {
    const { dispositivo, portas, avisosDePerda } = montar({ atrasoBootMs: 50 })
    await conectarComPlacaPronta(dispositivo, 120)
    const comandosAteAqui = portas[0]?.comandos.length ?? 0

    portas[0]?.reiniciarPlaca()
    await avancar(100)

    expect(avisosDePerda).toEqual(['O JoyForce foi reiniciado no meio do uso.'])
    expect(portas[0]?.fechamentos).toBe(1)
    // Depois do reinício não manda HELLO: a pessoa decide se reconecta.
    expect(portas[0]?.comandos).toHaveLength(comandosAteAqui)
  })

  it('cabo puxado durante a conexão: não espera o prazo de 3 s', async () => {
    const { dispositivo, portas, avisosDePerda } = montar({ atrasoBootMs: 600 })
    const resultado = dispositivo.conectar().then(
      () => 'conectou',
      (falha: ErroConexao) => falha.message,
    )
    await avancar(200)

    portas[0]?.desconectarCabo()

    // Resolve só com as promessas, sem avançar o relógio.
    await expect(resultado).resolves.toBe(MENSAGEM_DE_CABO)
    expect(avisosDePerda).toEqual([MENSAGEM_DE_CABO])
  })

  it('o aviso de perda pode ser cancelado', async () => {
    const { dispositivo, portas, avisosDePerda } = montar({ jaIniciada: true })
    const cancelar = dispositivo.emPerdaDeConexao(() => {
      throw new Error('não deveria ser chamado')
    })
    await conectarComPlacaPronta(dispositivo, 60)
    cancelar()

    portas[0]?.desconectarCabo()
    await avancar(20)

    expect(avisosDePerda).toEqual([MENSAGEM_DE_CABO])
  })

  it('trata como perda uma porta aberta que não entrega fluxo de leitura', async () => {
    const fechar = vi.fn(async () => undefined)
    const dispositivo = new DispositivoJoyForce({
      direcao: 'FRENTE',
      entrada: { requestPort: async () => ({ open: async () => undefined, close: fechar, readable: null, writable: null }) },
    })

    await expect(dispositivo.conectar()).rejects.toBeInstanceOf(ErroConexao)
    expect(fechar).toHaveBeenCalledTimes(1)
  })

  it('trata como perda um fluxo que se fecha sem a porta sumir', async () => {
    const fechar = vi.fn(async () => undefined)
    const dispositivo = new DispositivoJoyForce({
      direcao: 'FRENTE',
      entrada: {
        requestPort: async () => ({
          open: async () => undefined,
          close: fechar,
          readable: new ReadableStream<Uint8Array>({
            start: (controlador) => controlador.close(),
          }),
          writable: new WritableStream<Uint8Array>(),
        }),
      },
    })

    await expect(dispositivo.conectar()).rejects.toBeInstanceOf(ErroConexao)
    expect(fechar).toHaveBeenCalledTimes(1)
  })

  it('trata como perda uma escrita que o navegador recusa', async () => {
    const dispositivo = new DispositivoJoyForce({
      direcao: 'FRENTE',
      entrada: {
        requestPort: async () => ({
          open: async () => undefined,
          close: async () => undefined,
          readable: new ReadableStream<Uint8Array>(),
          writable: new WritableStream<Uint8Array>({
            write: () => {
              throw new DOMException('Failed to write to serial port.', 'NetworkError')
            },
          }),
        }),
      },
    })

    await expect(dispositivo.conectar()).rejects.toThrow('A conexão com o JoyForce foi interrompida.')
  })

  it('explica quando a porta abre sem canal de escrita', async () => {
    const porta = new PortaJoyForceSimulada({ jaIniciada: true })
    const abrir = porta.open.bind(porta)
    porta.open = async () => {
      await abrir()
      porta.writable = null
    }
    const dispositivo = new DispositivoJoyForce({ direcao: 'FRENTE', entrada: { requestPort: async () => porta } })

    await expect(dispositivo.conectar()).rejects.toThrow('A porta do JoyForce está fechada.')

    // A porta ficou aberta depois da falha: desconectar continua conseguindo fechá-la.
    await dispositivo.desconectar()
    expect(porta.fechamentos).toBe(1)
  })
})

describe('desconectar', () => {
  it('fecha a porta e interrompe o sinal', async () => {
    const { dispositivo, portas, requestPort, amostras, avisosDePerda } = montar({ jaIniciada: true })
    await conectarComPlacaPronta(dispositivo, 100)
    expect(amostras.length).toBeGreaterThan(0)

    await dispositivo.desconectar()
    const ateAqui = amostras.length
    await avancar(200)

    expect(portas[0]?.fechamentos).toBe(1)
    expect(amostras).toHaveLength(ateAqui)
    expect(avisosDePerda).toHaveLength(0)

    const reconexao = dispositivo.conectar()
    await avancar(120)
    await expect(reconexao).resolves.toBeUndefined()
    expect(requestPort).toHaveBeenCalledTimes(2)
  })

  it('cancela a conexão que estava em curso', async () => {
    const { dispositivo, portas } = montar({ muda: true })
    const estado = acompanhar(dispositivo.conectar())
    await avancar(500)

    await dispositivo.desconectar()

    expect(estado.situacao).toContain('cancelada')
    expect(portas[0]?.fechamentos).toBe(1)
  })

  it('fecha a porta escolhida depois do desconectar, se o seletor ainda estava aberto', async () => {
    let entregarPorta: ((porta: PortaJoyForceSimulada) => void) | undefined
    const requestPort = vi.fn(
      () =>
        new Promise<PortaJoyForceSimulada>((resolver) => {
          entregarPorta = resolver
        }),
    )
    const dispositivo = new DispositivoJoyForce({ direcao: 'FRENTE', entrada: { requestPort } })

    const estado = acompanhar(dispositivo.conectar())
    await avancar(1)
    await dispositivo.desconectar()

    const porta = new PortaJoyForceSimulada({ jaIniciada: true })
    entregarPorta?.(porta)
    await avancar(60)

    expect(estado.situacao).toContain('cancelada')
    expect(porta.fechamentos).toBe(1)
    expect(porta.comandos).toEqual([])
  })

  it('pode ser chamado sem nunca ter conectado', async () => {
    const { dispositivo } = montar({ jaIniciada: true })

    await expect(dispositivo.desconectar()).resolves.toBeUndefined()
  })
})
