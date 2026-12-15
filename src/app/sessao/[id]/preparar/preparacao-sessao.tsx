'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Botao } from '@/components/Botao'
import { Card } from '@/components/Card'
import { GraficoSinal } from '@/components/GraficoSinal'
import { IconeCheck } from '@/components/Icones'
import { formatarMedida, rotuloDirecao } from '@/lib/domain/constantes'
import {
  JANELA_CALIBRACAO_MS,
  LIMIAR_CALIBRACAO_UNIDADES,
  TIMEOUT_CONEXAO_MS,
} from '@/lib/domain/constantes'
import { calibrar, mensagemDeErro } from '@/lib/api-client'
import { criarBarramento } from '@/lib/device/barramento'
import {
  criarDispositivo,
  devolverFonte,
  fonteInicial,
  lembrarFonte,
  serialDisponivel,
  tomarFonte,
} from '@/lib/device/fonte-da-sessao'
import type { FonteSinal } from '@/lib/device/fonte-da-sessao'
import type { Amostra, Dispositivo } from '@/lib/device/tipos'
import type { ExercicioDTO } from '@/lib/domain/contratos'

type EstadoConexao = 'desconectado' | 'conectando' | 'conectado' | 'falhou'
type FaseCalibracao = 'aguardando' | 'fixando' | 'coletando' | 'verificando' | 'aceita' | 'rejeitada'

function Chip({ tom, children }: { tom: 'ok' | 'ativo' | 'parado' | 'erro'; children: string }) {
  const classes = {
    ok: 'bg-brand-soft text-brand-strong',
    ativo: 'bg-warn-soft text-warn',
    parado: 'bg-paper text-muted border border-line',
    erro: 'bg-danger-soft text-danger',
  }[tom]
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${classes}`}>
      {children}
    </span>
  )
}

function calibracaoEmCurso(fase: FaseCalibracao): boolean {
  return fase === 'fixando' || fase === 'coletando' || fase === 'verificando'
}

type PropriedadesPreparacao = {
  sessaoId: string
  pacienteId: string
  pacienteNome?: string | null
  exercicio: ExercicioDTO
  /** Sessão retomada já com calibração aceita (RF-03 cumprido antes). */
  calibracaoAceita: boolean
}

export function PreparacaoSessao({
  sessaoId,
  pacienteId,
  pacienteNome = null,
  exercicio,
  calibracaoAceita,
}: PropriedadesPreparacao) {
  const navegador = useRouter()

  const barramentoRef = useRef<ReturnType<typeof criarBarramento> | null>(null)
  if (barramentoRef.current === null) barramentoRef.current = criarBarramento()

  const dispositivoRef = useRef<Dispositivo | null>(null)
  const cancelarRepassoRef = useRef<(() => void) | null>(null)
  const cancelarPerdaRef = useRef<(() => void) | null>(null)
  // Espelham o estado para a limpeza do efeito, que roda sem o render mais recente.
  const fonteRef = useRef<FonteSinal>('demo')
  const estadoConexaoRef = useRef<EstadoConexao>('desconectado')
  const faseCalibracaoRef = useRef<FaseCalibracao>(calibracaoAceita ? 'aceita' : 'aguardando')

  const [tipoDispositivo, definirTipoDispositivo] = useState<FonteSinal>('demo')
  // Lido depois da montagem: o servidor não tem Web Serial e o HTML não pode divergir.
  const [temWebSerial, definirTemWebSerial] = useState(false)
  const [estadoConexao, definirEstadoConexao] = useState<EstadoConexao>('desconectado')
  const [contagemConexao, definirContagemConexao] = useState(0)
  const [erroConexao, definirErroConexao] = useState<string | null>(null)

  const [faseCalibracao, definirFaseCalibracao] = useState<FaseCalibracao>(
    calibracaoAceita ? 'aceita' : 'aguardando',
  )
  const [progressoCalibracao, definirProgressoCalibracao] = useState(0)
  const [variacaoAoVivo, definirVariacaoAoVivo] = useState<number | null>(null)
  const [variacaoMedida, definirVariacaoMedida] = useState<number | null>(null)
  /** Motivo de uma calibração recusada por erro (rede, servidor), mostrado no próprio cartão. */
  const [erroCalibracao, definirErroCalibracao] = useState<string | null>(null)

  const dadosCalibracaoRef = useRef({ minimo: Infinity, maximo: -Infinity, soma: 0, contador: 0 })
  const cancelarCalibracaoRef = useRef<(() => void) | null>(null)
  const cronCalibracaoRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const cronConexaoRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const mudarEstadoConexao = useCallback((estado: EstadoConexao) => {
    estadoConexaoRef.current = estado
    definirEstadoConexao(estado)
  }, [])

  const mudarFaseCalibracao = useCallback((fase: FaseCalibracao) => {
    faseCalibracaoRef.current = fase
    definirFaseCalibracao(fase)
  }, [])

  const limparCrons = useCallback(() => {
    if (cronCalibracaoRef.current !== null) {
      clearInterval(cronCalibracaoRef.current)
      cronCalibracaoRef.current = null
    }
    if (cronConexaoRef.current !== null) {
      clearInterval(cronConexaoRef.current)
      cronConexaoRef.current = null
    }
    if (cancelarCalibracaoRef.current !== null) {
      cancelarCalibracaoRef.current()
      cancelarCalibracaoRef.current = null
    }
  }, [])

  /** O cabo foi puxado ou a placa reiniciou: volta a "Desconectado" e cancela o que estava em curso. */
  const aoPerderDispositivo = useCallback(
    (motivo: string) => {
      limparCrons()
      mudarEstadoConexao('falhou')
      definirErroConexao(motivo)
      if (!calibracaoAceita) {
        mudarFaseCalibracao('aguardando')
        definirVariacaoAoVivo(null)
        definirVariacaoMedida(null)
      }
    },
    [calibracaoAceita, limparCrons, mudarEstadoConexao, mudarFaseCalibracao],
  )

  const trocarDispositivo = useCallback(
    (tipo: FonteSinal, adotado?: Dispositivo) => {
      limparCrons()
      if (cancelarRepassoRef.current !== null) {
        cancelarRepassoRef.current()
        cancelarRepassoRef.current = null
      }
      if (cancelarPerdaRef.current !== null) {
        cancelarPerdaRef.current()
        cancelarPerdaRef.current = null
      }
      // A fonte adotada já está aberta (veio da tela de execução); qualquer outra é fechada.
      if (adotado === undefined) {
        const anterior = dispositivoRef.current
        if (anterior) void anterior.desconectar()
      }

      const barramento = barramentoRef.current
      if (!barramento) return
      const novo = adotado ?? criarDispositivo(tipo, exercicio.direcao)
      dispositivoRef.current = novo
      fonteRef.current = tipo
      cancelarRepassoRef.current = novo.emAmostra((amostra) => barramento.emitir(amostra))
      cancelarPerdaRef.current = novo.emPerdaDeConexao(aoPerderDispositivo)
      lembrarFonte(sessaoId, tipo)
      definirTipoDispositivo(tipo)
      mudarEstadoConexao(adotado ? 'conectado' : 'desconectado')
      definirErroConexao(null)
      definirContagemConexao(0)
      if (!calibracaoAceita) {
        mudarFaseCalibracao('aguardando')
        definirVariacaoAoVivo(null)
        definirVariacaoMedida(null)
      }
    },
    [aoPerderDispositivo, calibracaoAceita, exercicio.direcao, limparCrons, mudarEstadoConexao, mudarFaseCalibracao, sessaoId],
  )

  useEffect(() => {
    definirTemWebSerial(serialDisponivel())
    // Se a execução devolveu o JoyForce desta sessão, ele é reaproveitado já conectado.
    const guardada = tomarFonte(sessaoId)
    trocarDispositivo(guardada?.fonte ?? fonteInicial(sessaoId), guardada?.dispositivo)
    return () => {
      limparCrons()
      if (cancelarRepassoRef.current !== null) {
        cancelarRepassoRef.current()
        cancelarRepassoRef.current = null
      }
      if (cancelarPerdaRef.current !== null) {
        cancelarPerdaRef.current()
        cancelarPerdaRef.current = null
      }
      const dispositivo = dispositivoRef.current
      dispositivoRef.current = null
      if (!dispositivo) return
      // Com o JoyForce real conectado, a porta fica aberta para a próxima tela da
      // sessão: fechá-la reinicia a placa e apaga a referência recém-calibrada.
      if (fonteRef.current === 'real' && estadoConexaoRef.current === 'conectado') {
        devolverFonte(sessaoId, 'real', dispositivo)
      } else {
        void dispositivo.desconectar()
      }
    }
  }, [sessaoId, trocarDispositivo, limparCrons])

  const inscreverNoSinal = useCallback((aoReceber: (amostra: Amostra) => void) => {
    const barramento = barramentoRef.current
    if (!barramento) return () => undefined
    return barramento.inscrever(aoReceber)
  }, [])

  /* ------------------------------------------------------------ conexão */

  async function conectar() {
    const dispositivo = dispositivoRef.current
    if (!dispositivo || estadoConexao === 'conectando') return
    mudarEstadoConexao('conectando')
    definirErroConexao(null)
    const inicio = performance.now()
    const cron = setInterval(() => {
      definirContagemConexao(performance.now() - inicio)
    }, 100)
    cronConexaoRef.current = cron
    try {
      await dispositivo.conectar()
      if (dispositivoRef.current !== dispositivo) return // a fonte foi trocada enquanto conectava
      mudarEstadoConexao('conectado')
    } catch (falha) {
      if (dispositivoRef.current !== dispositivo) return
      mudarEstadoConexao('falhou')
      definirErroConexao(mensagemDeErro(falha))
    } finally {
      clearInterval(cron)
      if (cronConexaoRef.current === cron) cronConexaoRef.current = null
    }
  }

  /* ---------------------------------------------------------- calibração */

  async function iniciarCalibracao() {
    const barramento = barramentoRef.current
    const dispositivo = dispositivoRef.current
    if (!barramento || !dispositivo || calibracaoEmCurso(faseCalibracaoRef.current)) return

    dadosCalibracaoRef.current = { minimo: Infinity, maximo: -Infinity, soma: 0, contador: 0 }
    definirVariacaoAoVivo(null)
    definirVariacaoMedida(null)
    definirErroCalibracao(null)

    // Antes da janela de repouso, a posição atual vira a referência do dispositivo
    // (RF-03). No circuito real é o comando ZERO; a janela só começa depois do aviso.
    mudarFaseCalibracao('fixando')
    try {
      await dispositivo.fixarReferencia()
    } catch (falha) {
      if (dispositivoRef.current !== dispositivo) return
      mudarFaseCalibracao('aguardando')
      definirErroConexao(mensagemDeErro(falha))
      return
    }
    if (dispositivoRef.current !== dispositivo) return

    mudarFaseCalibracao('coletando')
    definirProgressoCalibracao(0)

    cancelarCalibracaoRef.current = barramento.inscrever((amostra) => {
      const dados = dadosCalibracaoRef.current
      dados.minimo = Math.min(dados.minimo, amostra.valor)
      dados.maximo = Math.max(dados.maximo, amostra.valor)
      dados.soma += amostra.valor
      dados.contador += 1
    })

    const inicio = performance.now()
    cronCalibracaoRef.current = setInterval(() => {
      const decorrido = performance.now() - inicio
      definirProgressoCalibracao(decorrido)
      const dados = dadosCalibracaoRef.current
      if (dados.contador > 0 && Number.isFinite(dados.minimo)) {
        definirVariacaoAoVivo(dados.maximo - dados.minimo)
      }
      if (decorrido >= JANELA_CALIBRACAO_MS) {
        limparCrons()
        void concluirCalibracao(decorrido)
      }
    }, 100)
  }

  async function concluirCalibracao(decorridoMs: number) {
    const dados = dadosCalibracaoRef.current
    const minimo = Number.isFinite(dados.minimo) ? dados.minimo : 0
    const maximo = Number.isFinite(dados.maximo) ? dados.maximo : 0
    const variacaoMax = Math.max(0, maximo - minimo)
    const referencia = dados.contador > 0 ? dados.soma / dados.contador : 0
    mudarFaseCalibracao('verificando')
    definirVariacaoMedida(variacaoMax)
    try {
      const resultado = await calibrar(sessaoId, {
        referencia: Math.round(referencia * 10) / 10,
        variacaoMax: Math.round(variacaoMax * 10) / 10,
        duracaoMs: Math.round(decorridoMs),
      })
      mudarFaseCalibracao(resultado.aceita ? 'aceita' : 'rejeitada')
    } catch (falha) {
      // Falha ao registrar (rede, servidor): não é a variação que passou do limite.
      mudarFaseCalibracao('rejeitada')
      definirVariacaoAoVivo(null)
      definirVariacaoMedida(null)
      definirErroCalibracao(mensagemDeErro(falha))
    }
  }

  /* ------------------------------------------------------------- derivação */

  const conectado = estadoConexao === 'conectado'
  const calibrada = faseCalibracao === 'aceita'
  const emCurso = calibracaoEmCurso(faseCalibracao)
  const podeIniciarExercicio = conectado && calibrada
  const podeCalibrar = conectado && !calibrada

  const progressoJanelaPct = Math.min(100, Math.round((progressoCalibracao / JANELA_CALIBRACAO_MS) * 100))
  const variacaoExibida =
    variacaoAoVivo ?? (faseCalibracao === 'rejeitada' ? variacaoMedida : null)
  const variacaoPct =
    variacaoExibida !== null
      ? Math.min(100, Math.round((variacaoExibida / (LIMIAR_CALIBRACAO_UNIDADES * 2)) * 100))
      : 0
  const variacaoAcimaLimite =
    variacaoExibida !== null && variacaoExibida > LIMIAR_CALIBRACAO_UNIDADES

  const etapas = [
    { numero: 1, rotulo: 'Conectar', concluida: conectado, ativa: !conectado },
    { numero: 2, rotulo: 'Calibrar', concluida: calibrada, ativa: conectado && !calibrada },
    { numero: 3, rotulo: 'Iniciar', concluida: podeIniciarExercicio, ativa: podeIniciarExercicio },
  ]

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="etiqueta">{pacienteNome ? `Sessão · ${pacienteNome}` : 'Sessão'}</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">Preparar o exercício</h1>
          <p className="mt-1 text-sm text-muted">
            Conecte o dispositivo, mantenha-o em repouso para calibrar e só então inicie.
          </p>
        </div>
        <Link
          href={`/fisio/pacientes/${pacienteId}`}
          className="text-sm font-medium text-brand hover:underline"
        >
          Cancelar e voltar para a ficha
        </Link>
      </div>

      {/* Indicador de progresso em 3 etapas */}
      <ol aria-label="Etapas da preparação" className="grid grid-cols-3 gap-2">
        {etapas.map((etapa) => (
          <li
            key={etapa.numero}
            className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
              etapa.concluida
                ? 'border-brand/40 bg-brand-soft text-brand-strong'
                : etapa.ativa
                  ? 'border-brand bg-card text-ink'
                  : 'border-line bg-paper/50 text-muted'
            }`}
          >
            <span
              className={`numero flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] ${
                etapa.concluida
                  ? 'bg-brand text-white'
                  : etapa.ativa
                    ? 'bg-ink text-paper'
                    : 'bg-line text-muted'
              }`}
            >
              {etapa.concluida ? <IconeCheck className="h-3 w-3" /> : etapa.numero}
            </span>
            <span className="truncate">{etapa.rotulo}</span>
          </li>
        ))}
      </ol>

      <Card>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold">Sinal do dispositivo</h2>
          <Chip tom={conectado ? 'ok' : 'parado'}>{conectado ? 'Transmitindo' : 'Sem sinal'}</Chip>
        </div>
        <GraficoSinal
          inscrever={inscreverNoSinal}
          zonaNeutraMin={exercicio.zonaNeutraMin}
          zonaNeutraMax={exercicio.zonaNeutraMax}
          limiar={exercicio.limiar}
          altura={150}
        />
      </Card>

      <Card>
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">
            <span className="numero mr-2 text-muted">1</span>Conectar
          </h2>
          <Chip
            tom={
              estadoConexao === 'conectado'
                ? 'ok'
                : estadoConexao === 'falhou'
                  ? 'erro'
                  : estadoConexao === 'conectando'
                    ? 'ativo'
                    : 'parado'
            }
          >
            {estadoConexao === 'conectado'
              ? 'Conectado'
              : estadoConexao === 'conectando'
                ? 'Conectando…'
                : 'Desconectado'}
          </Chip>
        </div>

        <p className="mt-2 text-sm text-muted">
          A confirmação tem {TIMEOUT_CONEXAO_MS / 1000} s (RF-02). Estourou o prazo, a sessão fica
          bloqueada até conectar de novo.
        </p>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Botao onClick={conectar} disabled={conectado} carregando={estadoConexao === 'conectando'}>
            {conectado ? 'Conectado' : 'Conectar dispositivo'}
          </Botao>
          {estadoConexao === 'conectando' && tipoDispositivo === 'demo' ? (
            <span className="numero text-sm text-muted">
              {(contagemConexao / 1000).toFixed(1)} s de {TIMEOUT_CONEXAO_MS / 1000} s
            </span>
          ) : null}
          {estadoConexao === 'conectando' && tipoDispositivo === 'real' ? (
            <span className="text-sm text-muted">
              Escolha a porta do JoyForce na janela que o navegador abriu.
            </span>
          ) : null}
        </div>

        {erroConexao ? (
          <p role="alert" className="mt-2 text-sm text-danger">
            {erroConexao}
          </p>
        ) : null}

        <div className="mt-4 border-t border-line pt-3">
          <p className="text-sm text-muted">
            Fonte do sinal:{' '}
            <span className="font-medium text-ink">
              {tipoDispositivo === 'demo' ? 'dispositivo de demonstração' : 'JoyForce real (USB)'}
            </span>
            {tipoDispositivo === 'demo' ? ' (funciona sem hardware)' : ''}
          </p>
          {temWebSerial ? (
            <div className="mt-2 flex flex-wrap gap-2">
              {tipoDispositivo === 'demo' ? (
                <Botao variante="secundario" onClick={() => trocarDispositivo('real')}>
                  Usar dispositivo real
                </Botao>
              ) : (
                <Botao variante="secundario" onClick={() => trocarDispositivo('demo')}>
                  Voltar para a demonstração
                </Botao>
              )}
            </div>
          ) : null}
        </div>
      </Card>

      <Card>
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">
            <span className="numero mr-2 text-muted">2</span>Calibrar
          </h2>
          <Chip
            tom={
              faseCalibracao === 'aceita'
                ? 'ok'
                : faseCalibracao === 'rejeitada'
                  ? 'erro'
                  : faseCalibracao === 'aguardando'
                    ? 'parado'
                    : 'ativo'
            }
          >
            {faseCalibracao === 'aceita'
              ? 'Calibração aceita'
              : faseCalibracao === 'rejeitada'
                ? 'Calibração rejeitada'
                : faseCalibracao === 'aguardando'
                  ? 'Aguardando'
                  : faseCalibracao === 'verificando'
                    ? 'Verificando…'
                    : faseCalibracao === 'fixando'
                      ? 'Fixando referência…'
                      : 'Coletando…'}
          </Chip>
        </div>

        <p role="status" aria-live="polite" className="mt-2 text-sm text-muted">
          {faseCalibracao === 'fixando'
            ? 'A posição em que o dispositivo está agora passa a ser a referência. Mantenha-o em repouso.'
            : faseCalibracao === 'coletando'
              ? 'Mantenha o dispositivo em repouso — coletando a janela de 3 s.'
              : faseCalibracao === 'aceita'
                ? 'Referência aceita: a variação em repouso ficou dentro do limite.'
                : faseCalibracao === 'rejeitada'
                  ? (erroCalibracao ?? 'A variação em repouso passou do limite. Afaste interferências e tente de novo.')
                  : 'Durante a calibração, o dispositivo deve ficar parado sobre a mesa.'}
        </p>

        {/* Medidor visual da janela de 3 s e da variação ao vivo vs limite de 50 unid. */}
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <div className="flex items-baseline justify-between gap-2">
              <p className="etiqueta">Variação em repouso</p>
              <span className="numero text-xs text-muted">limite ≤ {LIMIAR_CALIBRACAO_UNIDADES} unid.</span>
            </div>
            <p className="numero mt-1 text-xl font-semibold">
              {variacaoExibida !== null ? formatarMedida(variacaoExibida) : '—'}
              <span className="ml-1 text-xs font-normal text-muted">unid.</span>
            </p>
            <div className="relative mt-2 h-2 w-full overflow-hidden rounded-full bg-line">
              <div
                aria-hidden="true"
                className="absolute bottom-0 top-0 left-1/2 z-10 w-0.5 bg-ink/40"
                title={`Limite: ${LIMIAR_CALIBRACAO_UNIDADES} unidades`}
              />
              <div
                className={`h-full rounded-full transition-all duration-100 ${
                  variacaoAcimaLimite ? 'bg-danger' : 'bg-brand'
                }`}
                style={{ width: `${variacaoPct}%` }}
              />
            </div>
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-2">
              <p className="etiqueta">Janela de repouso</p>
              <span className="numero text-xs text-muted">meta {JANELA_CALIBRACAO_MS / 1000} s</span>
            </div>
            <p className="numero mt-1 text-xl font-semibold">
              {Math.min(JANELA_CALIBRACAO_MS, progressoCalibracao) / 1000 > 0
                ? `${(Math.min(JANELA_CALIBRACAO_MS, progressoCalibracao) / 1000).toFixed(1)} s`
                : '—'}
              <span className="ml-1 text-xs font-normal text-muted">
                de {JANELA_CALIBRACAO_MS / 1000} s
              </span>
            </p>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-line">
              <div
                className="h-full rounded-full bg-brand transition-all duration-100"
                style={{ width: `${faseCalibracao === 'aceita' ? 100 : progressoJanelaPct}%` }}
              />
            </div>
          </div>
        </div>

        {faseCalibracao === 'rejeitada' && variacaoMedida !== null ? (
          <p role="alert" className="mt-3 text-sm text-danger">
            Variação medida: {formatarMedida(variacaoMedida)} unidades — acima de{' '}
            {LIMIAR_CALIBRACAO_UNIDADES}.
          </p>
        ) : null}

        <div className="mt-4">
          <Botao onClick={() => void iniciarCalibracao()} disabled={!podeCalibrar} carregando={emCurso}>
            {faseCalibracao === 'aceita'
              ? 'Calibração concluída'
              : faseCalibracao === 'rejeitada'
                ? 'Tentar calibrar de novo'
                : emCurso
                  ? 'Calibrando…'
                  : 'Iniciar calibração'}
          </Botao>
          {!conectado && !calibrada ? (
            <p className="mt-2 text-xs text-muted">Conecte o dispositivo para liberar a calibração.</p>
          ) : null}
        </div>
      </Card>

      <Card>
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">
            <span className="numero mr-2 text-muted">3</span>Exercício
          </h2>
          <Chip tom={podeIniciarExercicio ? 'ok' : 'parado'}>
            {podeIniciarExercicio ? 'Pronto' : 'Bloqueado'}
          </Chip>
        </div>

        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
          <div>
            <dt className="etiqueta">Direção</dt>
            <dd className="mt-0.5 font-semibold">{rotuloDirecao[exercicio.direcao]}</dd>
          </div>
          <div>
            <dt className="etiqueta">Zona neutra</dt>
            <dd className="numero mt-0.5 font-semibold">
              {exercicio.zonaNeutraMin} a {exercicio.zonaNeutraMax}
            </dd>
          </div>
          <div>
            <dt className="etiqueta">Limiar</dt>
            <dd className="numero mt-0.5 font-semibold">{exercicio.limiar} unid.</dd>
          </div>
          <div>
            <dt className="etiqueta">Tempo por repetição</dt>
            <dd className="numero mt-0.5 font-semibold">{exercicio.tempoMaxMs / 1000} s</dd>
          </div>
        </dl>

        <div className="mt-4">
          <div className="flex flex-wrap gap-2">
            <Botao
              tamanho="grande"
              disabled={!podeIniciarExercicio}
              onClick={() => navegador.push(`/sessao/${sessaoId}/executar`)}
            >
              Iniciar exercício
            </Botao>
            <Botao
              tamanho="grande"
              variante="secundario"
              disabled={!podeIniciarExercicio}
              onClick={() => navegador.push(`/sessao/${sessaoId}/figuras`)}
            >
              Jogo de figuras
            </Botao>
          </div>
          {!podeIniciarExercicio ? (
            <p className="mt-2 text-xs text-muted" aria-live="polite">
              {calibracaoAceita
                ? 'Conecte o dispositivo para retomar esta sessão.'
                : 'O botão libera com conexão confirmada e calibração aceita.'}
            </p>
          ) : null}
        </div>
      </Card>
    </div>
  )
}
