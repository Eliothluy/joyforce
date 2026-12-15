import { beforeEach, describe, expect, it, vi } from 'vitest'

/*
 * Regra do servidor para POST /api/sessoes/:id/calibracao (RF-03), com o
 * Prisma substituído por um dublê: nenhum banco é necessário.
 */
const banco = vi.hoisted(() => ({
  sessao: {
    findFirst: vi.fn(),
    update: vi.fn(),
  },
}))
vi.mock('@/lib/server/prisma', () => ({ prisma: banco }))

const { registrarCalibracao } = await import('@/lib/server/sessoes')

function sessao(status: 'PREPARANDO' | 'EM_ANDAMENTO' | 'CONCLUIDA' | 'ABORTADA', calibracaoAceita: boolean) {
  return {
    id: 'ses_1',
    pacienteId: 'pac_1',
    status,
    inicio: new Date('2026-12-14T20:00:00Z'),
    fim: null,
    totalRepeticoesValidas: 0,
    amplitudeMaxima: 0,
    calibracaoAceita,
    ultimaSequencia: 0,
  }
}

const valida = { referencia: 0.4, variacaoMax: 1, duracaoMs: 3002 }

beforeEach(() => {
  banco.sessao.update.mockImplementation(async ({ data }: { data: object }) => ({
    ...sessao('PREPARANDO', false),
    ...data,
  }))
})

describe('Calibração no servidor (RF-03)', () => {
  it('primeira calibração válida libera a sessão (PREPARANDO → EM_ANDAMENTO)', async () => {
    banco.sessao.findFirst.mockResolvedValue(sessao('PREPARANDO', false))
    const resultado = await registrarCalibracao('usr_1', 'ses_1', valida)
    expect(resultado.aceita).toBe(true)
    expect(banco.sessao.update).toHaveBeenCalledWith({
      where: { id: 'ses_1' },
      data: { status: 'EM_ANDAMENTO', calibracaoAceita: true },
    })
  })

  it('recalibrar com a sessão já EM_ANDAMENTO é aceito, sem mexer no banco', async () => {
    banco.sessao.findFirst.mockResolvedValue(sessao('EM_ANDAMENTO', true))
    const resultado = await registrarCalibracao('usr_1', 'ses_1', valida)
    expect(resultado.aceita).toBe(true)
    expect(resultado.sessao.status).toBe('EM_ANDAMENTO')
    expect(banco.sessao.update).not.toHaveBeenCalled()
  })

  it('variação acima de 50 é recusada também na recalibração', async () => {
    banco.sessao.findFirst.mockResolvedValue(sessao('EM_ANDAMENTO', true))
    const resultado = await registrarCalibracao('usr_1', 'ses_1', { ...valida, variacaoMax: 50.1 })
    expect(resultado.aceita).toBe(false)
  })

  it('limites inclusivos: 50 unidades e 2900 ms são aceitos', async () => {
    banco.sessao.findFirst.mockResolvedValue(sessao('PREPARANDO', false))
    expect((await registrarCalibracao('usr_1', 'ses_1', { ...valida, variacaoMax: 50, duracaoMs: 2900 })).aceita).toBe(true)
    banco.sessao.findFirst.mockResolvedValue(sessao('PREPARANDO', false))
    expect((await registrarCalibracao('usr_1', 'ses_1', { ...valida, duracaoMs: 2899 })).aceita).toBe(false)
  })

  it('sessão concluída ou abortada responde 409', async () => {
    for (const status of ['CONCLUIDA', 'ABORTADA'] as const) {
      banco.sessao.findFirst.mockResolvedValue(sessao(status, true))
      await expect(registrarCalibracao('usr_1', 'ses_1', valida)).rejects.toMatchObject({ status: 409 })
    }
  })

  it('sessão de outro fisioterapeuta (ou inexistente) responde 404', async () => {
    banco.sessao.findFirst.mockResolvedValue(null)
    await expect(registrarCalibracao('usr_1', 'ses_x', valida)).rejects.toMatchObject({ status: 404 })
  })
})
