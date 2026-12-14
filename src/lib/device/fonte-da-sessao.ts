/**
 * Fonte de sinal de uma sessão: cria o dispositivo e o mantém entre as telas.
 *
 * As telas da sessão (preparação e execução) só falam com a interface
 * `Dispositivo`. Este módulo é o ponto único que decide qual fonte existe e
 * quem a está usando:
 *
 * - `criarDispositivo` monta a fonte pedida, sem expor as classes concretas;
 * - `tomarFonte` / `devolverFonte` passam o JoyForce real de uma tela para a
 *   outra com a porta USB aberta. Fechar e reabrir a porta reinicia a placa e
 *   faria o dispositivo zerar no meio da sessão;
 * - `lembrarFonte` / `fonteLembrada` guardam, na aba, qual fonte a sessão
 *   usava. Depois de um recarregamento a tela sabe que deve pedir o aparelho
 *   de novo, em vez de cair na demonstração sem avisar.
 *
 * O estado vive no módulo (sobrevive à navegação dentro do site) e some com a
 * aba. Nada daqui guarda dado de paciente: apenas o tipo da fonte por sessão.
 */
import type { Direcao } from '@/lib/domain/contratos'
import { DispositivoJoyForce, serialDisponivel } from './dispositivo-joyforce'
import { FakeDevice } from './fake-device'
import type { Dispositivo } from './tipos'

export { serialDisponivel }

export type FonteSinal = 'demo' | 'real'

export type FonteGuardada = { fonte: FonteSinal; dispositivo: Dispositivo }

/**
 * Quanto tempo uma fonte devolvida espera pela próxima tela antes de a porta
 * fechar. Basta para a navegação, mesmo em rede lenta.
 */
export const CARENCIA_DA_FONTE_MS = 10_000

const PREFIXO_DA_CHAVE = 'joyforce.fonte.'

type FonteEmGuarda = FonteGuardada & { sessaoId: string }

let emGuarda: FonteEmGuarda | null = null
let cronDeLiberacao: ReturnType<typeof setTimeout> | null = null
let cancelarAvisoDePerda: (() => void) | null = null

/** Cria o dispositivo de uma fonte. */
export function criarDispositivo(fonte: FonteSinal, direcao: Direcao): Dispositivo {
  return fonte === 'real' ? new DispositivoJoyForce({ direcao }) : new FakeDevice()
}

/** Fonte com que uma sessão começa: a que a pessoa já usou nesta aba, ou a demonstração. */
export function fonteInicial(sessaoId: string): FonteSinal {
  return serialDisponivel() && fonteLembrada(sessaoId) === 'real' ? 'real' : 'demo'
}

function tirarDaGuarda(): FonteEmGuarda | null {
  const guardada = emGuarda
  emGuarda = null
  if (cronDeLiberacao !== null) {
    clearTimeout(cronDeLiberacao)
    cronDeLiberacao = null
  }
  if (cancelarAvisoDePerda !== null) {
    cancelarAvisoDePerda()
    cancelarAvisoDePerda = null
  }
  return guardada
}

function liberar(dispositivo: Dispositivo): void {
  // Não espera: fechar a porta não deve segurar a navegação.
  void dispositivo.desconectar()
}

/**
 * Toma a fonte que a tela anterior deixou para esta sessão. Se não houver, ou
 * se a guardada for de outra sessão, devolve null (e libera a estranha).
 */
export function tomarFonte(sessaoId: string): FonteGuardada | null {
  const guardada = tirarDaGuarda()
  if (guardada === null) return null
  if (guardada.sessaoId !== sessaoId) {
    liberar(guardada.dispositivo)
    return null
  }
  return { fonte: guardada.fonte, dispositivo: guardada.dispositivo }
}

/**
 * Devolve à guarda uma fonte ainda conectada. Ela fica aberta por
 * `CARENCIA_DA_FONTE_MS` à espera da próxima tela da sessão; ninguém tomando,
 * a porta fecha sozinha.
 */
export function devolverFonte(sessaoId: string, fonte: FonteSinal, dispositivo: Dispositivo): void {
  const anterior = tirarDaGuarda()
  if (anterior !== null && anterior.dispositivo !== dispositivo) liberar(anterior.dispositivo)

  emGuarda = { sessaoId, fonte, dispositivo }
  cronDeLiberacao = setTimeout(() => {
    const atual = tirarDaGuarda()
    if (atual !== null) liberar(atual.dispositivo)
  }, CARENCIA_DA_FONTE_MS)
  // Se o cabo for puxado enquanto ninguém usa, a fonte sai da guarda: não pode
  // ser entregue à próxima tela como se estivesse conectada.
  cancelarAvisoDePerda = dispositivo.emPerdaDeConexao(() => {
    if (emGuarda?.dispositivo !== dispositivo) return
    tirarDaGuarda()
    liberar(dispositivo)
  })
}

function armazenamentoDaAba(): Storage | null {
  // O acesso pode ser negado (ex.: navegação privada com dados do site bloqueados).
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage
  } catch {
    return null
  }
}

/** Guarda na aba qual fonte a sessão está usando. */
export function lembrarFonte(sessaoId: string, fonte: FonteSinal): void {
  try {
    armazenamentoDaAba()?.setItem(PREFIXO_DA_CHAVE + sessaoId, fonte)
  } catch {
    // Sem armazenamento: a próxima tela começa pela demonstração.
  }
}

/** Qual fonte a sessão usou nesta aba; sem registro, é a demonstração. */
export function fonteLembrada(sessaoId: string): FonteSinal {
  try {
    return armazenamentoDaAba()?.getItem(PREFIXO_DA_CHAVE + sessaoId) === 'real' ? 'real' : 'demo'
  } catch {
    return 'demo'
  }
}
