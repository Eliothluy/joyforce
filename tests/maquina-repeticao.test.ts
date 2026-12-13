import { describe, expect, it } from 'vitest'
import { criarMaquinaRepeticao } from '@/lib/device/maquina-repeticao'
import type { Amostra, ParametrosExercicio } from '@/lib/device/tipos'

const parametros: ParametrosExercicio = {
  zonaNeutraMin: -50,
  zonaNeutraMax: 50,
  limiar: 300,
  tempoMaxMs: 10_000,
}

const amostra = (t: number, valor: number): Amostra => ({ t, valor })

/** Sequência canônica: repouso → saída → limiar → volta à zona neutra. */
function ciclo(tVolta: number, valorPico = 350, parametrosExercicio = parametros) {
  const maquina = criarMaquinaRepeticao(parametrosExercicio)
  maquina.processar(amostra(0, 0))
  maquina.processar(amostra(100, 100))
  maquina.processar(amostra(500, valorPico))
  return { maquina, resultado: maquina.processar(amostra(tVolta, 0)) }
}

describe('RF-05 / T-01 — máquina de repetição', () => {
  it('conta repetição válida quando retorna exatamente em TMAX (fronteira inclusiva)', () => {
    const { maquina, resultado } = ciclo(10_100)
    expect(resultado).toEqual({
      tInicioMs: 100,
      duracaoMs: 10_000,
      amplitude: 350,
      valida: true,
    })
    expect(maquina.estado).toBe('DENTRO_ZONA')
  })

  it('aceita o valor exatamente igual ao limiar', () => {
    const { resultado } = ciclo(2_000, 300)
    expect(resultado?.valida).toBe(true)
  })

  it('não conta quando o limiar não é atingido', () => {
    const { resultado } = ciclo(2_000, 250)
    expect(resultado?.valida).toBe(false)
  })

  it('não conta quando TMAX é excedido', () => {
    const { resultado } = ciclo(10_101)
    expect(resultado?.valida).toBe(false)
    expect(resultado?.duracaoMs).toBe(10_001)
  })

  it('conta movimento no sentido negativo pelo valor absoluto', () => {
    const { resultado } = ciclo(1_000, -350)
    expect(resultado?.valida).toBe(true)
    expect(resultado?.amplitude).toBe(350)
  })

  it('não inicia ciclo enquanto a amostra permanece na zona neutra', () => {
    const maquina = criarMaquinaRepeticao(parametros)
    expect(maquina.processar(amostra(0, 30))).toBeNull()
    expect(maquina.processar(amostra(20_000, -30))).toBeNull()
    expect(maquina.estado).toBe('DENTRO_ZONA')
    expect(maquina.tempoCorrente(20_000)).toBe(0)
    expect(maquina.estourouTempo(20_000)).toBe(false)
  })

  it('expõe estados intermediários e sinaliza estouro de tempo durante o ciclo', () => {
    const maquina = criarMaquinaRepeticao(parametros)
    maquina.processar(amostra(100, 100))
    expect(maquina.estado).toBe('FORA_ZONA')
    expect(maquina.tSaidaMs).toBe(100)
    maquina.processar(amostra(500, 350))
    expect(maquina.estado).toBe('LIMIAR_ATINGIDO')
    expect(maquina.tempoCorrente(600)).toBe(500)
    expect(maquina.estourouTempo(10_101)).toBe(true)
  })

  it('reinicia o ciclo e zera amplitude e relógio', () => {
    const maquina = criarMaquinaRepeticao(parametros)
    maquina.processar(amostra(100, 312.34))
    maquina.reiniciar()
    expect(maquina.estado).toBe('DENTRO_ZONA')
    expect(maquina.tSaidaMs).toBe(0)
    expect(maquina.amplitudeCiclo).toBe(0)
  })

  it('arredonda a amplitude para uma casa decimal', () => {
    const maquina = criarMaquinaRepeticao(parametros)
    maquina.processar(amostra(0, 0))
    maquina.processar(amostra(100, 312.34))
    maquina.processar(amostra(500, 312.34))
    const resultado = maquina.processar(amostra(1_000, 0))
    expect(resultado?.amplitude).toBe(312.3)
  })

  it('respeita TMAX configurado diferente do padrão', () => {
    const curto = { ...parametros, tempoMaxMs: 5_000 }
    expect(ciclo(5_100, 350, curto).resultado?.valida).toBe(true)
    expect(ciclo(5_101, 350, curto).resultado?.valida).toBe(false)
  })
})
