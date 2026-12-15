'use client'

import { useEffect, useRef, useState } from 'react'
import type { PointerEvent as EventoPonteiro } from 'react'
import { useRouter } from 'next/navigation'
import { Botao } from '@/components/Botao'
import { concluirSessao, mensagemDeErro, registrarFigura } from '@/lib/api-client'
import { formatarMedida, rotuloFigura } from '@/lib/domain/constantes'
import { figurasJogo } from '@/lib/domain/contratos'
import type { ExercicioDTO, FiguraConcluidaDTO, FiguraJogo, SessaoDTO } from '@/lib/domain/contratos'
import { DispositivoJoyForce } from '@/lib/device/dispositivo-joyforce'
import { Tracado, cursorDaInclinacao } from '@/lib/device/figuras'
import type { Ponto } from '@/lib/device/figuras'
import {
  criarDispositivo,
  devolverFonte,
  fonteLembrada,
  serialDisponivel,
  tomarFonte,
} from '@/lib/device/fonte-da-sessao'
import type { AmostraJoyForce } from '@/lib/device/protocolo-joyforce'
import type { Dispositivo } from '@/lib/device/tipos'

type Modo = 'joyforce' | 'demo'
type EstadoConexao = 'desconectado' | 'conectando' | 'conectado' | 'falhou'

/** Inclinação que leva o cursor à borda da tela (unidades; ±1000 = ±45°). */
const OPCOES_MOVIMENTO = [
  { valor: 250, rotulo: 'pequeno' },
  { valor: 400, rotulo: 'médio' },
  { valor: 600, rotulo: 'normal' },
  { valor: 850, rotulo: 'grande' },
] as const

/** Largura da faixa aceita em volta do contorno (fração da tela). */
const OPCOES_DIFICULDADE = [
  { valor: 0.18, rotulo: 'fácil' },
  { valor: 0.12, rotulo: 'médio' },
  { valor: 0.07, rotulo: 'difícil' },
] as const

/* Cores do tema (globals.css), em hex para o canvas. */
const COR = {
  papel: '#f7f6f2',
  marcaSuave: '#e4f1ec',
  marca: '#0e6a55',
  sinal: '#b8622a',
  linha: '#dfe3e2',
}

type FiguraRegistrada = FiguraConcluidaDTO | { pendente: true; figura: FiguraJogo; tempoMs: number; precisao: number; erro: string }

function grausDe(unidades: number, amaxGraus: number): number {
  return Math.round((unidades / 1000) * amaxGraus)
}

export function JogoFiguras({
  sessao,
  exercicio,
  pacienteNome = null,
  figurasIniciais,
}: {
  sessao: SessaoDTO
  exercicio: ExercicioDTO
  pacienteNome?: string | null
  figurasIniciais: FiguraConcluidaDTO[]
}) {
  const navegador = useRouter()

  const [modo, definirModo] = useState<Modo>('demo')
  const [estadoConexao, definirEstadoConexao] = useState<EstadoConexao>('conectado')
  const [erroConexao, definirErroConexao] = useState<string | null>(null)
  const [nomeFonte, definirNomeFonte] = useState('Demonstração (mouse)')
  /** ±1000 unidades = ±45° no firmware 1.2.0. */
  const amaxGraus = 45

  const [figura, definirFigura] = useState<FiguraJogo>('CIRCULO')
  const [alcanceUnidades, definirAlcanceUnidades] = useState<number>(600)
  const [tolerancia, definirTolerancia] = useState<number>(0.12)

  const [cobertura, definirCobertura] = useState(0)
  const [precisao, definirPrecisao] = useState<number | null>(null)
  const [tempoMs, definirTempoMs] = useState(0)
  const [aviso, definirAviso] = useState<string | null>(null)
  const [registradas, definirRegistradas] = useState<FiguraRegistrada[]>(figurasIniciais)
  const [mensagem, definirMensagem] = useState<string | null>(null)
  const [encerrando, definirEncerrando] = useState(false)

  const dispositivoRef = useRef<Dispositivo | null>(null)
  const estadoConexaoRef = useRef<EstadoConexao>('conectado')
  const tracadoRef = useRef<Tracado>(new Tracado('CIRCULO', 0.12))
  const cursorRef = useRef<Ponto | null>(null)
  const alcanceRef = useRef(alcanceUnidades)
  alcanceRef.current = alcanceUnidades
  const telaRef = useRef<HTMLCanvasElement | null>(null)
  const palcoRef = useRef<HTMLDivElement | null>(null)
  const arrastandoRef = useRef(false)
  const confeteRef = useRef(0)
  const audioRef = useRef<AudioContext | null>(null)

  /* ----------------------------------------------------------- figura */

  function novaFigura(nova: FiguraJogo = figura, novaTolerancia: number = tolerancia) {
    tracadoRef.current = new Tracado(nova, novaTolerancia)
    definirFigura(nova)
    definirCobertura(0)
    definirPrecisao(null)
    definirTempoMs(0)
    definirAviso(null)
  }

  function proximaFigura() {
    const indice = figurasJogo.indexOf(figura)
    novaFigura(figurasJogo[(indice + 1) % figurasJogo.length] ?? 'CIRCULO')
  }

  function tocarFesta() {
    try {
      audioRef.current ??= new AudioContext()
      const audio = audioRef.current
      ;[523, 659, 784, 1047].forEach((frequencia, i) => {
        const oscilador = audio.createOscillator()
        const ganho = audio.createGain()
        const inicio = audio.currentTime + i * 0.12
        oscilador.type = 'triangle'
        oscilador.frequency.value = frequencia
        ganho.gain.setValueAtTime(0.12, inicio)
        ganho.gain.exponentialRampToValueAtTime(0.001, inicio + 0.18)
        oscilador.connect(ganho).connect(audio.destination)
        oscilador.start(inicio)
        oscilador.stop(inicio + 0.18)
      })
    } catch {
      // Sem áudio (navegador bloqueou): segue só com o visual.
    }
    confeteRef.current = 60
  }

  async function aoCompletar(tracado: Tracado) {
    const resumo = tracado.resumo(performance.now())
    tocarFesta()
    const precisaoFinal = resumo.precisao ?? 0
    definirAviso(
      `${rotuloFigura[resumo.figura]} completo em ${formatarMedida(resumo.tempoMs / 1000)} s · precisão ${precisaoFinal}%`,
    )
    try {
      const salva = await registrarFigura(sessao.id, {
        figura: resumo.figura,
        tempoMs: resumo.tempoMs,
        precisao: precisaoFinal,
        cobertura: resumo.cobertura,
        alcanceUnidades: alcanceRef.current,
        tolerancia: resumo.tolerancia,
      })
      definirRegistradas((atual) => [...atual, salva])
    } catch (falha) {
      definirRegistradas((atual) => [
        ...atual,
        { pendente: true, figura: resumo.figura, tempoMs: resumo.tempoMs, precisao: precisaoFinal, erro: mensagemDeErro(falha) },
      ])
    }
  }

  /** Posição do cursor (normalizada) vinda do JoyForce ou do mouse. */
  function moverCursor(alvo: Ponto, suavizar: boolean) {
    const atual = cursorRef.current
    const cursor: Ponto =
      suavizar && atual ? [atual[0] + (alvo[0] - atual[0]) * 0.5, atual[1] + (alvo[1] - atual[1]) * 0.5] : alvo
    cursorRef.current = cursor
    const tracado = tracadoRef.current
    if (tracado.avancar(cursor[0], cursor[1], performance.now())) void aoCompletar(tracado)
  }

  /* ----------------------------------------------------- dispositivo */

  function mudarEstadoConexao(estado: EstadoConexao) {
    estadoConexaoRef.current = estado
    definirEstadoConexao(estado)
  }

  /** Chamar de dentro de um clique quando a porta estiver fechada (o navegador exige o gesto). */
  async function conectar() {
    const dispositivo = dispositivoRef.current
    if (!dispositivo) return
    mudarEstadoConexao('conectando')
    definirErroConexao(null)
    try {
      await dispositivo.conectar()
      if (dispositivoRef.current === dispositivo) mudarEstadoConexao('conectado')
    } catch (falha) {
      if (dispositivoRef.current !== dispositivo) return
      mudarEstadoConexao('falhou')
      definirErroConexao(mensagemDeErro(falha))
    }
  }

  async function recalibrar() {
    const dispositivo = dispositivoRef.current
    if (!(dispositivo instanceof DispositivoJoyForce)) return
    try {
      await dispositivo.fixarReferencia()
      cursorRef.current = null
      definirMensagem('Posição de repouso atualizada.')
    } catch (falha) {
      definirMensagem(mensagemDeErro(falha))
    }
  }

  useEffect(() => {
    // Mesma fonte da preparação e do exercício (fonte-da-sessao.ts): o JoyForce
    // real chega com a porta aberta e já calibrado. Depois de recarregar a página,
    // a porta só reabre com um clique em "Conectar JoyForce". Sem JoyForce: mouse.
    const guardada = tomarFonte(sessao.id)
    const fonte = guardada?.fonte ?? fonteLembrada(sessao.id)
    let dispositivo: Dispositivo | null = guardada?.dispositivo ?? null
    if (dispositivo === null && fonte === 'real' && serialDisponivel()) {
      dispositivo = criarDispositivo('real', exercicio.direcao)
    }
    dispositivoRef.current = dispositivo

    let cancelarInclinacao = () => undefined as void
    let cancelarPerda = () => undefined as void
    if (dispositivo instanceof DispositivoJoyForce) {
      definirModo('joyforce')
      definirNomeFonte(dispositivo.nome)
      cancelarInclinacao = dispositivo.emInclinacao((inclinacao: AmostraJoyForce) => {
        moverCursor(cursorDaInclinacao(inclinacao.x, inclinacao.y, alcanceRef.current), true)
      })
      cancelarPerda = dispositivo.emPerdaDeConexao((motivo) => {
        mudarEstadoConexao('falhou')
        definirErroConexao(motivo)
      })
      if (guardada !== null) void conectar()
      else mudarEstadoConexao('desconectado')
    } else {
      definirModo('demo')
      mudarEstadoConexao('conectado')
    }

    return () => {
      cancelarInclinacao()
      cancelarPerda()
      dispositivoRef.current = null
      if (!dispositivo) return
      // JoyForce conectado: a porta fica aberta para o exercício (fechá-la
      // reiniciaria a placa e apagaria a referência). Ninguém tomando, fecha sozinha.
      if (dispositivo instanceof DispositivoJoyForce && estadoConexaoRef.current === 'conectado') {
        devolverFonte(sessao.id, 'real', dispositivo)
      } else {
        void dispositivo.desconectar()
      }
    }
    // Uma vez só: os callbacks leem refs e atualizam estado na forma funcional.
  }, [])

  /* ----------------------------------------------------------- desenho */

  useEffect(() => {
    let quadro = 0
    let ultimoPainel = 0
    const desenhar = (agora: number) => {
      quadro = requestAnimationFrame(desenhar)
      const tela = telaRef.current
      const contexto = tela?.getContext('2d')
      if (!tela || !contexto) return
      const lado = tela.width
      const centro = lado / 2
      const raio = lado * 0.46
      const P = ([x, y]: Ponto): [number, number] => [centro + x * raio, centro - y * raio]
      const tracado = tracadoRef.current

      contexto.clearRect(0, 0, lado, lado)
      const caminho = (pontos: readonly Ponto[]) => {
        contexto.beginPath()
        pontos.forEach((ponto, i) => {
          const [x, y] = P(ponto)
          if (i === 0) contexto.moveTo(x, y)
          else contexto.lineTo(x, y)
        })
      }

      // faixa aceita + contorno tracejado
      contexto.lineCap = 'round'
      contexto.lineJoin = 'round'
      contexto.lineWidth = tracado.tolerancia * raio * 2
      contexto.strokeStyle = 'rgba(223, 227, 226, 0.08)'
      caminho(tracado.contorno)
      contexto.stroke()
      contexto.lineWidth = 4
      contexto.setLineDash([14, 12])
      contexto.strokeStyle = 'rgba(223, 227, 226, 0.45)'
      caminho(tracado.contorno)
      contexto.stroke()
      contexto.setLineDash([])

      // pontos de controle: acendem quando o paciente passa por eles
      for (const controle of tracado.pontos) {
        const [x, y] = P(controle.ponto)
        contexto.beginPath()
        contexto.arc(x, y, controle.aceso ? 13 : 6, 0, Math.PI * 2)
        contexto.fillStyle = controle.aceso ? COR.marcaSuave : 'rgba(247, 246, 242, 0.25)'
        contexto.fill()
      }

      // traço do paciente
      if (tracado.rastro.length > 1) {
        contexto.lineWidth = 5
        contexto.strokeStyle = 'rgba(184, 98, 42, 0.75)'
        caminho(tracado.rastro)
        contexto.stroke()
      }
      if (tracado.fimMs !== null) {
        contexto.lineWidth = 12
        contexto.strokeStyle = COR.marcaSuave
        caminho(tracado.contorno)
        contexto.stroke()
      }

      // centro (repouso) e cursor
      contexto.beginPath()
      contexto.arc(centro, centro, 7, 0, Math.PI * 2)
      contexto.fillStyle = 'rgba(247, 246, 242, 0.3)'
      contexto.fill()
      const cursor = cursorRef.current
      if (cursor) {
        const [x, y] = P(cursor)
        contexto.beginPath()
        contexto.arc(x, y, 22, 0, Math.PI * 2)
        contexto.fillStyle = COR.sinal
        contexto.fill()
        contexto.lineWidth = 5
        contexto.strokeStyle = COR.papel
        contexto.stroke()
      }

      if (confeteRef.current > 0) {
        confeteRef.current -= 1
        const cores = [COR.marcaSuave, COR.sinal, COR.linha, COR.marca]
        for (let i = 0; i < 40; i += 1) {
          contexto.fillStyle = cores[i % cores.length] ?? COR.sinal
          contexto.fillRect(Math.random() * lado, Math.random() * lado, 10, 10)
        }
      }

      if (agora - ultimoPainel > 150) {
        ultimoPainel = agora
        definirCobertura(Math.round(tracado.cobertura() * 100))
        const p = tracado.precisao()
        definirPrecisao(p === null ? null : Math.round(p * 100))
        definirTempoMs(tracado.tempoMs(agora))
      }
    }
    quadro = requestAnimationFrame(desenhar)
    return () => cancelAnimationFrame(quadro)
  }, [])

  /* ------------------------------------------- mouse / toque (demonstração) */

  function aoMoverPonteiro(evento: EventoPonteiro<HTMLCanvasElement>) {
    if (modo !== 'demo' || !arrastandoRef.current) return
    const tela = telaRef.current
    if (!tela) return
    const retangulo = tela.getBoundingClientRect()
    const escala = tela.width / retangulo.width
    const centro = tela.width / 2
    const raio = tela.width * 0.46
    const x = ((evento.clientX - retangulo.left) * escala - centro) / raio
    const y = -((evento.clientY - retangulo.top) * escala - centro) / raio
    moverCursor([Math.max(-1, Math.min(1, x)), Math.max(-1, Math.min(1, y))], false)
  }

  /* -------------------------------------------------------- encerramento */

  async function concluir() {
    definirEncerrando(true)
    definirMensagem(null)
    try {
      await concluirSessao(sessao.id)
      navegador.replace(`/sessao/${sessao.id}/resultado`)
    } catch (falha) {
      definirMensagem(mensagemDeErro(falha))
      definirEncerrando(false)
    }
  }

  function telaCheia() {
    const palco = palcoRef.current
    if (!palco) return
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
    else void palco.requestFullscreen?.().catch(() => undefined)
  }

  /* ------------------------------------------------------------- visual */

  const conectado = modo === 'demo' || estadoConexao === 'conectado'
  const completas = registradas.length

  return (
    <div ref={palcoRef} className="kiosk flex min-h-dvh flex-col p-3 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm font-semibold tracking-tight">
            Jogo de figuras
            {pacienteNome ? <span className="ml-2 font-normal text-paper/70">· {pacienteNome}</span> : null}
          </span>
          <span
            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
              conectado ? 'bg-brand-soft text-brand-strong' : 'bg-warn-soft text-warn'
            }`}
          >
            {modo === 'demo'
              ? 'Demonstração'
              : estadoConexao === 'conectado'
                ? 'Conectado'
                : estadoConexao === 'conectando'
                  ? 'Conectando…'
                  : 'Desconectado'}
          </span>
          <span className="text-xs text-paper/70">{nomeFonte}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Botao variante="secundario" onClick={telaCheia}>
            Tela cheia
          </Botao>
          <Botao variante="secundario" onClick={() => navegador.push(`/sessao/${sessao.id}/executar`)} disabled={encerrando}>
            Ir para o exercício
          </Botao>
          <Botao onClick={() => void concluir()} carregando={encerrando}>
            Concluir sessão
          </Botao>
        </div>
      </div>

      {modo === 'joyforce' && (estadoConexao === 'falhou' || estadoConexao === 'desconectado') ? (
        <div className="mt-3 rounded-lg border border-signal/40 bg-signal-soft px-4 py-3 text-sm text-signal">
          <p className="font-semibold">
            {estadoConexao === 'falhou' ? 'Não foi possível conectar ao JoyForce.' : 'O JoyForce está desconectado.'}
          </p>
          {erroConexao ? <p className="mt-0.5">{erroConexao}</p> : null}
          <div className="mt-2">
            <Botao variante="secundario" onClick={() => void conectar()}>
              Conectar JoyForce
            </Botao>
          </div>
        </div>
      ) : null}

      {mensagem ? (
        <p role="status" className="mt-3 rounded-lg border border-line/30 px-4 py-2 text-sm text-paper/90">
          {mensagem}
        </p>
      ) : null}

      <div className="mt-3 flex flex-wrap justify-center gap-2" role="group" aria-label="Escolha da figura">
        {figurasJogo.map((opcao) => (
          <button
            key={opcao}
            type="button"
            onClick={() => novaFigura(opcao)}
            aria-pressed={opcao === figura}
            className={`rounded-lg border px-4 py-2 text-base font-medium transition-colors ${
              opcao === figura
                ? 'border-brand-soft bg-brand-soft text-brand-strong'
                : 'border-line/30 text-paper/85 hover:bg-paper/10'
            }`}
          >
            {rotuloFigura[opcao]}
          </button>
        ))}
      </div>

      <div className="mt-3 grid flex-1 gap-4 lg:grid-cols-[1fr_300px]">
        <div className="relative mx-auto aspect-square w-full max-w-[min(72dvh,100%)]">
          <canvas
            ref={telaRef}
            width={900}
            height={900}
            className="card h-full w-full touch-none"
            onPointerDown={(evento) => {
              if (modo !== 'demo') return
              arrastandoRef.current = true
              evento.currentTarget.setPointerCapture(evento.pointerId)
              aoMoverPonteiro(evento)
            }}
            onPointerMove={aoMoverPonteiro}
            onPointerUp={() => {
              arrastandoRef.current = false
            }}
            aria-label={`Contorno da figura ${rotuloFigura[figura]}`}
          />
          {aviso ? (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 p-6 text-center">
              <p className="text-4xl font-semibold text-brand-soft">Muito bem!</p>
              <p className="text-lg">{aviso}</p>
              <p className="text-sm text-paper/70">Volte ao centro e escolha a próxima figura.</p>
            </div>
          ) : cobertura === 0 ? (
            <p className="pointer-events-none absolute inset-x-0 bottom-6 text-center text-sm text-paper/70">
              {modo === 'demo'
                ? 'Demonstração: arraste com o mouse ou o dedo por cima do contorno.'
                : 'Incline o JoyForce para levar a bolinha por cima do contorno.'}
            </p>
          ) : null}
        </div>

        <aside className="flex flex-col gap-4">
          <div className="card p-4">
            <p className="etiqueta text-paper/70">Figura atual</p>
            <p className="numero mt-1 text-4xl font-semibold text-brand-soft">{cobertura}%</p>
            <p className="text-xs text-paper/70">do contorno formado</p>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-paper/15">
              <div className="h-full rounded-full bg-brand-soft transition-all duration-150" style={{ width: `${cobertura}%` }} />
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
              <div>
                <dt className="text-paper/70">Precisão</dt>
                <dd className="numero font-semibold">{precisao === null ? '—' : `${precisao}%`}</dd>
              </div>
              <div>
                <dt className="text-paper/70">Tempo</dt>
                <dd className="numero font-semibold">{tempoMs > 0 ? `${formatarMedida(tempoMs / 1000)} s` : '—'}</dd>
              </div>
            </dl>
            <div className="mt-3 flex flex-wrap gap-2">
              <Botao variante="secundario" onClick={() => novaFigura()}>
                Recomeçar
              </Botao>
              <Botao variante="secundario" onClick={proximaFigura}>
                Próxima figura
              </Botao>
            </div>
          </div>

          <div className="card p-4 text-sm">
            <label className="flex items-center justify-between gap-2">
              <span className="text-paper/70">Movimento</span>
              <select
                value={alcanceUnidades}
                onChange={(evento) => definirAlcanceUnidades(Number(evento.target.value))}
                className="rounded-md border border-line/30 bg-ink px-2 py-1 text-paper"
              >
                {OPCOES_MOVIMENTO.map((opcao) => (
                  <option key={opcao.valor} value={opcao.valor}>
                    {opcao.rotulo} (~{grausDe(opcao.valor, amaxGraus)}°)
                  </option>
                ))}
              </select>
            </label>
            <label className="mt-2 flex items-center justify-between gap-2">
              <span className="text-paper/70">Dificuldade</span>
              <select
                value={tolerancia}
                onChange={(evento) => {
                  const nova = Number(evento.target.value)
                  definirTolerancia(nova)
                  novaFigura(figura, nova)
                }}
                className="rounded-md border border-line/30 bg-ink px-2 py-1 text-paper"
              >
                {OPCOES_DIFICULDADE.map((opcao) => (
                  <option key={opcao.valor} value={opcao.valor}>
                    {opcao.rotulo}
                  </option>
                ))}
              </select>
            </label>
            {modo === 'joyforce' ? (
              <div className="mt-3">
                <Botao variante="secundario" onClick={() => void recalibrar()} disabled={!conectado}>
                  Recalibrar repouso
                </Botao>
              </div>
            ) : null}
          </div>

          <div className="card p-4 text-sm">
            <p className="etiqueta text-paper/70">Figuras completas nesta sessão · {completas}</p>
            {completas === 0 ? (
              <p className="mt-2 text-paper/70">Nenhuma ainda.</p>
            ) : (
              <ul className="mt-2 flex max-h-56 flex-col gap-1 overflow-auto">
                {[...registradas].reverse().map((item, indice) => (
                  <li key={'id' in item ? item.id : `pendente-${indice}`} className="flex justify-between gap-2">
                    <span>{rotuloFigura[item.figura]}</span>
                    <span className="numero text-paper/80">
                      {formatarMedida(item.tempoMs / 1000)} s · {item.precisao}%
                      {'pendente' in item ? <span className="ml-1 text-signal" title={item.erro}>não salva</span> : null}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>
    </div>
  )
}
