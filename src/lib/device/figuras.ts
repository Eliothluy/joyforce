/**
 * Jogo de formar figuras — lógica pura (sem tela, sem dispositivo).
 *
 * O paciente leva o cursor por cima do contorno da figura. Cada um dos
 * PONTOS_DE_CONTROLE acende quando o cursor passa a menos de `tolerancia` dele;
 * a figura termina quando todos acendem.
 *
 * Coordenadas normalizadas: centro (0,0) = repouso, ±1 = borda da tela,
 * +y = para cima (= inclinar para a frente). Com o JoyForce:
 *   cursor = [x / alcanceUnidades, y / alcanceUnidades], limitado a −1…+1.
 *
 * Métricas (resumo): tempo do primeiro ao último ponto aceso; precisão = % das
 * amostras, depois do primeiro ponto aceso, que ficaram dentro da faixa.
 */
import type { FiguraJogo } from '@/lib/domain/contratos'

export type Ponto = readonly [number, number]

export const PONTOS_DE_CONTROLE = 48

function fechar(pontos: Ponto[]): Ponto[] {
  const primeiro = pontos[0]
  return primeiro ? [...pontos, primeiro] : pontos
}

/** Contorno de cada figura (polilinha fechada). */
export const CONTORNOS: Record<FiguraJogo, () => Ponto[]> = {
  CIRCULO: () =>
    Array.from({ length: 121 }, (_, i): Ponto => {
      const a = (i / 120) * 2 * Math.PI + Math.PI / 2
      return [0.7 * Math.cos(a), 0.7 * Math.sin(a)]
    }),
  QUADRADO: () => fechar([[-0.6, 0.6], [0.6, 0.6], [0.6, -0.6], [-0.6, -0.6]]),
  TRIANGULO: () => fechar([[0, 0.75], [0.72, -0.55], [-0.72, -0.55]]),
  ESTRELA: () =>
    fechar(
      Array.from({ length: 10 }, (_, i): Ponto => {
        const a = Math.PI / 2 + (i * Math.PI) / 5
        const r = i % 2 === 1 ? 0.32 : 0.78
        return [r * Math.cos(a), r * Math.sin(a)]
      }),
    ),
  CORACAO: () =>
    Array.from({ length: 121 }, (_, i): Ponto => {
      const t = (i / 120) * 2 * Math.PI
      const x = 0.78 * Math.sin(t) ** 3
      const y = 0.05 + (0.78 * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))) / 17
      return [x, y]
    }),
}

/** Distribui pontos a cada `passo` ao longo da polilinha. */
export function densificar(pontos: Ponto[], passo = 0.01): Ponto[] {
  const saida: Ponto[] = []
  for (let i = 0; i < pontos.length - 1; i += 1) {
    const inicio = pontos[i]
    const fim = pontos[i + 1]
    if (!inicio || !fim) continue
    const n = Math.max(1, Math.ceil(Math.hypot(fim[0] - inicio[0], fim[1] - inicio[1]) / passo))
    for (let k = 0; k < n; k += 1) {
      saida.push([inicio[0] + ((fim[0] - inicio[0]) * k) / n, inicio[1] + ((fim[1] - inicio[1]) * k) / n])
    }
  }
  const ultimo = pontos[pontos.length - 1]
  if (ultimo) saida.push(ultimo)
  return saida
}

export type PontoDeControle = { ponto: Ponto; aceso: boolean }

export type ResumoTracado = {
  figura: FiguraJogo
  completa: boolean
  /** 0–100 */
  cobertura: number
  /** 0–100; null antes do primeiro ponto aceso */
  precisao: number | null
  tempoMs: number
  tolerancia: number
}

export class Tracado {
  readonly contorno: Ponto[]
  readonly pontos: PontoDeControle[]
  readonly rastro: Ponto[] = []
  inicioMs: number | null = null
  fimMs: number | null = null
  private amostras = 0
  private dentro = 0

  constructor(
    readonly figura: FiguraJogo,
    readonly tolerancia: number,
  ) {
    this.contorno = densificar(CONTORNOS[figura]())
    const passo = this.contorno.length / PONTOS_DE_CONTROLE
    this.pontos = Array.from({ length: PONTOS_DE_CONTROLE }, (_, i) => ({
      ponto: this.contorno[Math.floor(i * passo)] ?? [0, 0],
      aceso: false,
    }))
  }

  /** Menor distância do ponto (x, y) ao contorno. */
  distancia(x: number, y: number): number {
    let menor = Infinity
    for (const [cx, cy] of this.contorno) {
      const d = (cx - x) ** 2 + (cy - y) ** 2
      if (d < menor) menor = d
    }
    return Math.sqrt(menor)
  }

  /** Consome a posição do cursor. Devolve true no instante em que a figura fica completa. */
  avancar(x: number, y: number, agoraMs: number): boolean {
    if (this.fimMs !== null) return false
    let acendeu = false
    for (const controle of this.pontos) {
      if (!controle.aceso && Math.hypot(controle.ponto[0] - x, controle.ponto[1] - y) < this.tolerancia) {
        controle.aceso = true
        acendeu = true
      }
    }
    if (acendeu && this.inicioMs === null) this.inicioMs = agoraMs
    if (this.inicioMs !== null) {
      this.rastro.push([x, y])
      if (this.rastro.length > 4000) this.rastro.shift()
      this.amostras += 1
      if (this.distancia(x, y) < this.tolerancia) this.dentro += 1
    }
    if (this.cobertura() >= 1) {
      this.fimMs = agoraMs
      return true
    }
    return false
  }

  cobertura(): number {
    return this.pontos.filter((controle) => controle.aceso).length / this.pontos.length
  }

  precisao(): number | null {
    return this.amostras > 0 ? this.dentro / this.amostras : null
  }

  tempoMs(agoraMs: number): number {
    if (this.inicioMs === null) return 0
    return Math.max(0, Math.round((this.fimMs ?? agoraMs) - this.inicioMs))
  }

  resumo(agoraMs: number): ResumoTracado {
    const precisao = this.precisao()
    return {
      figura: this.figura,
      completa: this.fimMs !== null,
      cobertura: Math.round(this.cobertura() * 100),
      precisao: precisao === null ? null : Math.round(precisao * 100),
      tempoMs: this.tempoMs(agoraMs),
      tolerancia: this.tolerancia,
    }
  }
}

/** Inclinação (unidades do dispositivo) → posição normalizada do cursor. */
export function cursorDaInclinacao(x: number, y: number, alcanceUnidades: number): Ponto {
  const limitar = (valor: number) => Math.max(-1, Math.min(1, valor))
  return [limitar(x / alcanceUnidades), limitar(y / alcanceUnidades)]
}
