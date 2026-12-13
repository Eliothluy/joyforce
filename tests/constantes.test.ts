import { describe, expect, it } from 'vitest'
import {
  DURACAO_SESSAO_REFERENCIA_MS,
  INTERVALO_AMOSTRA_MS,
  JANELA_CALIBRACAO_MS,
  LIMIAR_CALIBRACAO_UNIDADES,
  META_P95_MS,
  PERDA_MAXIMA_SESSAO,
  TAXA_AMOSTRAGEM_HZ,
  TEMPO_MAX_REPETICAO_MS,
  TELEFONE_DIGITOS,
  TIMEOUT_CONEXAO_MS,
  formatarData,
  formatarMedida,
  idadeEmAnos,
  rotuloDirecao,
  rotuloTipoAvaliacao,
} from '@/lib/domain/constantes'

describe('Limiares da ERS v1.0 centralizados', () => {
  it('mantém os valores exatos dos requisitos', () => {
    expect(TAXA_AMOSTRAGEM_HZ).toBe(50)
    expect(INTERVALO_AMOSTRA_MS).toBe(20)
    expect(TIMEOUT_CONEXAO_MS).toBe(3_000)
    expect(JANELA_CALIBRACAO_MS).toBe(3_000)
    expect(LIMIAR_CALIBRACAO_UNIDADES).toBe(50)
    expect(TEMPO_MAX_REPETICAO_MS).toBe(10_000)
    expect(META_P95_MS).toBe(100)
    expect(PERDA_MAXIMA_SESSAO).toBe(0.02)
    expect(DURACAO_SESSAO_REFERENCIA_MS).toBe(600_000)
    expect(TELEFONE_DIGITOS).toBe(10)
  })

  it('oferece rótulos em pt-BR para direção e tipo de avaliação', () => {
    expect(rotuloDirecao.FRENTE).toBe('Frente')
    expect(rotuloTipoAvaliacao.INICIAL).toBe('Avaliação inicial')
  })
})

describe('Formatação em pt-BR', () => {
  it('formata medida com no máximo uma casa decimal', () => {
    expect(formatarMedida(1_234.56)).toBe('1.234,6')
    expect(formatarMedida(300)).toBe('300')
  })

  it('formata data AAAA-MM-DD sem deslocar o dia', () => {
    expect(formatarData('1980-03-15')).toBe('15/03/1980')
  })

  it('calcula idade com data de referência explícita', () => {
    expect(idadeEmAnos('2000-06-15', new Date(2026, 5, 15))).toBe(26)
    expect(idadeEmAnos('2000-06-15', new Date(2026, 5, 14))).toBe(25)
  })
})
