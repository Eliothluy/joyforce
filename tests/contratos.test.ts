import { describe, expect, it } from 'vitest'
import {
  avaliacaoCreateSchema,
  calibracaoCreateSchema,
  loteRepeticoesSchema,
  loginSchema,
  pacienteCreateSchema,
} from '@/lib/domain/contratos'

describe('RF-01 / HU-01 — cadastro de paciente', () => {
  const valido = {
    nome: 'Ana Souza',
    dataNascimento: '1980-03-15',
    lesaoDiagnostico: 'ombro direito',
    telefone: '9198765432',
  }

  it('aceita telefone com exatamente 10 dígitos', () => {
    expect(pacienteCreateSchema.safeParse(valido).success).toBe(true)
  })

  it('rejeita telefone com 9 dígitos', () => {
    expect(pacienteCreateSchema.safeParse({ ...valido, telefone: '123456789' }).success).toBe(false)
  })

  it('rejeita data no futuro', () => {
    const futuro = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)
    expect(pacienteCreateSchema.safeParse({ ...valido, dataNascimento: futuro }).success).toBe(false)
  })

  it('rejeita campos obrigatórios ausentes ou muito curtos', () => {
    expect(pacienteCreateSchema.safeParse({ ...valido, nome: 'A' }).success).toBe(false)
    expect(pacienteCreateSchema.safeParse({ ...valido, lesaoDiagnostico: '' }).success).toBe(false)
  })
})

describe('RF-03 — calibração', () => {
  it('aceita referência decimal e duração de 3,0 s (regressão do bug de .int())', () => {
    const resultado = calibracaoCreateSchema.safeParse({
      referencia: 12.5,
      variacaoMax: 50,
      duracaoMs: 3_000,
    })
    expect(resultado.success).toBe(true)
  })

  it('rejeita duração acima do limite superior', () => {
    expect(
      calibracaoCreateSchema.safeParse({ referencia: 0, variacaoMax: 50, duracaoMs: 60_001 }).success,
    ).toBe(false)
  })
})

describe('RF-04 / RF-08 — avaliação e lotes de repetição', () => {
  it('coage medidas inteiras e rejeita valores fora da faixa', () => {
    const base = {
      alcanceFrente: '120',
      alcanceTras: 90,
      alcanceEsquerda: 80,
      alcanceDireita: 70,
    }
    expect(avaliacaoCreateSchema.safeParse(base).success).toBe(true)
    expect(avaliacaoCreateSchema.safeParse({ ...base, alcanceFrente: -1 }).success).toBe(false)
    expect(avaliacaoCreateSchema.safeParse({ ...base, alcanceFrente: 5_001 }).success).toBe(false)
  })

  it('limita o lote a 1..500 repetições e exige sequência positiva', () => {
    const repeticao = { tInicioMs: 0, duracaoMs: 1_000, amplitude: 300, valida: true }
    expect(loteRepeticoesSchema.safeParse({ sequencia: 1, repeticoes: [repeticao] }).success).toBe(true)
    expect(loteRepeticoesSchema.safeParse({ sequencia: 1, repeticoes: [] }).success).toBe(false)
    expect(
      loteRepeticoesSchema.safeParse({ sequencia: 1, repeticoes: Array(501).fill(repeticao) }).success,
    ).toBe(false)
    expect(loteRepeticoesSchema.safeParse({ sequencia: 0, repeticoes: [repeticao] }).success).toBe(false)
  })
})

describe('RF-01 pré-condição — autenticação', () => {
  it('valida e normaliza e-mail e exige senha de pelo menos 6 caracteres', () => {
    expect(loginSchema.parse({ email: ' ANA@JOYFORCE.APP ', senha: 'joyforce123' })).toEqual({
      email: 'ana@joyforce.app',
      senha: 'joyforce123',
    })
    expect(loginSchema.safeParse({ email: 'invalido', senha: 'joyforce123' }).success).toBe(false)
    expect(loginSchema.safeParse({ email: 'ana@joyforce.app', senha: '12345' }).success).toBe(false)
  })
})
