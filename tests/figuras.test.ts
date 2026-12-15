import { describe, expect, it } from 'vitest'
import { figuraCreateSchema, figurasJogo } from '@/lib/domain/contratos'
import { CONTORNOS, PONTOS_DE_CONTROLE, Tracado, cursorDaInclinacao, densificar } from '@/lib/device/figuras'

describe('Jogo de figuras — traçado', () => {
  it('percorrer o contorno completa todas as figuras; ficar parado no centro não', () => {
    for (const figura of figurasJogo) {
      const tracado = new Tracado(figura, 0.12)
      let t = 0
      for (let i = 0; i < 50; i += 1) expect(tracado.avancar(0, 0, (t += 20))).toBe(false)
      expect(tracado.inicioMs).toBeNull()

      let completou = false
      for (const [x, y] of tracado.contorno) {
        if (tracado.avancar(x + 0.03, y, (t += 20))) completou = true
      }
      expect(completou, figura).toBe(true)
      const resumo = tracado.resumo(t)
      expect(resumo).toMatchObject({ figura, completa: true, cobertura: 100 })
      expect(resumo.precisao ?? 0).toBeGreaterThanOrEqual(95)
      expect(resumo.tempoMs).toBeGreaterThan(0)
    }
  })

  it('traço fora da faixa baixa a precisão', () => {
    const tracado = new Tracado('QUADRADO', 0.08)
    let t = 0
    tracado.contorno.forEach(([x, y], i) => {
      const fator = i % 2 === 1 ? 0.8 : 1
      tracado.avancar(x * fator, y * fator, (t += 20))
    })
    expect(tracado.resumo(t).precisao ?? 100).toBeLessThan(70)
  })

  it('depois de completa, a figura não muda mais', () => {
    const tracado = new Tracado('TRIANGULO', 0.12)
    let t = 0
    for (const [x, y] of tracado.contorno) tracado.avancar(x, y, (t += 20))
    const antes = tracado.resumo(t)
    expect(tracado.avancar(0.9, 0.9, t + 1000)).toBe(false)
    expect(tracado.resumo(t + 1000)).toEqual(antes)
  })

  it(`cada figura tem ${PONTOS_DE_CONTROLE} pontos de controle sobre o contorno`, () => {
    for (const figura of figurasJogo) {
      const tracado = new Tracado(figura, 0.12)
      expect(tracado.pontos).toHaveLength(PONTOS_DE_CONTROLE)
      for (const { ponto } of tracado.pontos) expect(tracado.distancia(ponto[0], ponto[1])).toBeLessThan(1e-9)
    }
  })

  it('densificar mantém os pontos a no máximo `passo` de distância', () => {
    const pontos = densificar(CONTORNOS.QUADRADO(), 0.01)
    for (let i = 1; i < pontos.length; i += 1) {
      const [ax, ay] = pontos[i - 1] ?? [0, 0]
      const [bx, by] = pontos[i] ?? [0, 0]
      expect(Math.hypot(bx - ax, by - ay)).toBeLessThanOrEqual(0.0100001)
    }
  })
})

describe('Jogo de figuras — cursor pela inclinação do JoyForce', () => {
  it('converte unidades em posição e limita à borda da tela', () => {
    expect(cursorDaInclinacao(300, -150, 600)).toEqual([0.5, -0.25])
    expect(cursorDaInclinacao(900, -2000, 600)).toEqual([1, -1])
  })
})

describe('Contrato — figura completa', () => {
  const valida = { figura: 'ESTRELA', tempoMs: 12_300, precisao: 87, cobertura: 100, alcanceUnidades: 600, tolerancia: 0.12 }

  it('aceita uma figura válida', () => {
    expect(figuraCreateSchema.safeParse(valida).success).toBe(true)
  })

  it('recusa figura desconhecida, precisão acima de 100 e alcance fora da faixa', () => {
    expect(figuraCreateSchema.safeParse({ ...valida, figura: 'LOSANGO' }).success).toBe(false)
    expect(figuraCreateSchema.safeParse({ ...valida, precisao: 101 }).success).toBe(false)
    expect(figuraCreateSchema.safeParse({ ...valida, alcanceUnidades: 1500 }).success).toBe(false)
    expect(figuraCreateSchema.safeParse({ ...valida, tempoMs: -1 }).success).toBe(false)
  })
})
