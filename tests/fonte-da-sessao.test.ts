import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CARENCIA_DA_FONTE_MS,
  criarDispositivo,
  devolverFonte,
  fonteInicial,
  fonteLembrada,
  lembrarFonte,
  serialDisponivel,
  tomarFonte,
} from '@/lib/device/fonte-da-sessao'
import { DispositivoJoyForce } from '@/lib/device/dispositivo-joyforce'
import { FakeDevice } from '@/lib/device/fake-device'
import type { Dispositivo } from '@/lib/device/tipos'

/** Um dispositivo qualquer que anota o que fizeram com ele. */
function dispositivoFalso() {
  const avisosDePerda = new Set<(motivo: string) => void>()
  const dispositivo: Dispositivo = {
    nome: 'de teste',
    conectar: async () => undefined,
    desconectar: vi.fn(async () => undefined),
    emAmostra: () => () => undefined,
    emPerdaDeConexao: (aviso) => {
      avisosDePerda.add(aviso)
      return () => {
        avisosDePerda.delete(aviso)
      }
    },
    fixarReferencia: async () => undefined,
    iniciarExercicio: () => undefined,
    parar: () => undefined,
  }
  return {
    dispositivo,
    desconectar: vi.mocked(dispositivo.desconectar),
    avisarPerda: (motivo: string) => {
      for (const aviso of avisosDePerda) aviso(motivo)
    },
  }
}

/** Um sessionStorage de mentira, com o mesmo comportamento de guardar e ler. */
function criarArmazenamento(): { storage: Storage; mapa: Map<string, string> } {
  const mapa = new Map<string, string>()
  const storage = {
    get length() {
      return mapa.size
    },
    clear: () => mapa.clear(),
    getItem: (chave: string) => mapa.get(chave) ?? null,
    key: (indice: number) => [...mapa.keys()][indice] ?? null,
    removeItem: (chave: string) => {
      mapa.delete(chave)
    },
    setItem: (chave: string, valor: string) => {
      mapa.set(chave, valor)
    },
  } satisfies Storage
  return { storage, mapa }
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  // Ninguém pode herdar a fonte guardada pelo teste anterior.
  tomarFonte('qualquer')
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('criação do dispositivo', () => {
  it('a demonstração não precisa de hardware', () => {
    expect(criarDispositivo('demo', 'FRENTE')).toBeInstanceOf(FakeDevice)
  })

  it('a fonte real é o adaptador do circuito', () => {
    const dispositivo = criarDispositivo('real', 'FRENTE')
    expect(dispositivo).toBeInstanceOf(DispositivoJoyForce)
    expect(dispositivo.nome).toBe('JoyForce real')
  })
})

describe('passagem da fonte entre as telas da sessão', () => {
  it('entrega à tela seguinte o mesmo dispositivo, ainda sem fechar a porta', () => {
    const fonte = dispositivoFalso()
    devolverFonte('ses_1', 'real', fonte.dispositivo)

    expect(tomarFonte('ses_1')).toEqual({ fonte: 'real', dispositivo: fonte.dispositivo })
    expect(fonte.desconectar).not.toHaveBeenCalled()
  })

  it('devolve null quando não há fonte guardada', () => {
    expect(tomarFonte('ses_1')).toBeNull()
  })

  it('uma fonte só é entregue uma vez', () => {
    const fonte = dispositivoFalso()
    devolverFonte('ses_1', 'real', fonte.dispositivo)

    expect(tomarFonte('ses_1')).not.toBeNull()
    expect(tomarFonte('ses_1')).toBeNull()
  })

  it('não entrega para outra sessão e fecha a fonte estranha', () => {
    const fonte = dispositivoFalso()
    devolverFonte('ses_1', 'real', fonte.dispositivo)

    expect(tomarFonte('ses_2')).toBeNull()
    expect(fonte.desconectar).toHaveBeenCalledTimes(1)
  })

  it('fecha sozinha quando nenhuma tela a toma dentro da carência', () => {
    const fonte = dispositivoFalso()
    devolverFonte('ses_1', 'real', fonte.dispositivo)

    vi.advanceTimersByTime(CARENCIA_DA_FONTE_MS - 1)
    expect(fonte.desconectar).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1)
    expect(fonte.desconectar).toHaveBeenCalledTimes(1)
    expect(tomarFonte('ses_1')).toBeNull()
  })

  it('tomar a fonte cancela o fechamento', () => {
    const fonte = dispositivoFalso()
    devolverFonte('ses_1', 'demo', fonte.dispositivo)

    expect(tomarFonte('ses_1')).not.toBeNull()
    vi.advanceTimersByTime(CARENCIA_DA_FONTE_MS * 2)
    expect(fonte.desconectar).not.toHaveBeenCalled()
  })

  it('ao guardar outra fonte, a anterior é fechada e fica só a nova', () => {
    const anterior = dispositivoFalso()
    const nova = dispositivoFalso()
    devolverFonte('ses_1', 'demo', anterior.dispositivo)

    devolverFonte('ses_1', 'real', nova.dispositivo)

    expect(anterior.desconectar).toHaveBeenCalledTimes(1)
    expect(tomarFonte('ses_1')).toEqual({ fonte: 'real', dispositivo: nova.dispositivo })
  })
})

describe('fonte que some enquanto está guardada', () => {
  it('sai da guarda: a tela seguinte não pode recebê-la como conectada', () => {
    const fonte = dispositivoFalso()
    devolverFonte('ses_1', 'real', fonte.dispositivo)

    fonte.avisarPerda('O cabo USB foi desconectado.')

    expect(tomarFonte('ses_1')).toBeNull()
    expect(fonte.desconectar).toHaveBeenCalledTimes(1)
  })

  it('a perda de uma fonte já entregue não derruba a que está guardada', () => {
    const entregue = dispositivoFalso()
    const guardada = dispositivoFalso()
    devolverFonte('ses_1', 'real', entregue.dispositivo)
    expect(tomarFonte('ses_1')).not.toBeNull()
    devolverFonte('ses_1', 'real', guardada.dispositivo)

    entregue.avisarPerda('O cabo USB foi desconectado.')

    expect(tomarFonte('ses_1')).toEqual({ fonte: 'real', dispositivo: guardada.dispositivo })
    expect(guardada.desconectar).not.toHaveBeenCalled()
  })
})

describe('qual fonte a sessão estava usando nesta aba', () => {
  it('sem registro, é a demonstração', () => {
    expect(fonteLembrada('ses_1')).toBe('demo')
    expect(fonteInicial('ses_1')).toBe('demo')
  })

  it('lembra por sessão', () => {
    const { storage } = criarArmazenamento()
    vi.stubGlobal('sessionStorage', storage)

    lembrarFonte('ses_1', 'real')

    expect(fonteLembrada('ses_1')).toBe('real')
    expect(fonteLembrada('ses_2')).toBe('demo')
  })

  it('ignora um valor que não é fonte conhecida', () => {
    const { storage, mapa } = criarArmazenamento()
    vi.stubGlobal('sessionStorage', storage)
    mapa.set('joyforce.fonte.ses_1', 'outra coisa')

    expect(fonteLembrada('ses_1')).toBe('demo')
  })

  it('só começa pela fonte real se o navegador tiver Web Serial', () => {
    const { storage } = criarArmazenamento()
    vi.stubGlobal('sessionStorage', storage)
    lembrarFonte('ses_1', 'real')
    expect(serialDisponivel()).toBe(false)

    expect(fonteInicial('ses_1')).toBe('demo')

    vi.stubGlobal('navigator', { serial: { requestPort: async () => { throw new Error('não usado') } } })
    expect(serialDisponivel()).toBe(true)
    expect(fonteInicial('ses_1')).toBe('real')
  })

  it('não quebra quando o navegador bloqueia o armazenamento da aba', () => {
    // De propósito incompleto: basta que ler e gravar lancem a exceção do navegador.
    const bloqueado = {
      getItem: () => {
        throw new DOMException('Acesso negado.', 'SecurityError')
      },
      setItem: () => {
        throw new DOMException('Acesso negado.', 'SecurityError')
      },
    }
    vi.stubGlobal('sessionStorage', bloqueado)

    expect(() => lembrarFonte('ses_1', 'real')).not.toThrow()
    expect(fonteLembrada('ses_1')).toBe('demo')
  })
})
