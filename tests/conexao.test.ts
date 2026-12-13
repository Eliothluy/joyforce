import { describe, expect, it, vi } from 'vitest'
import { ErroConexao, comLimiteDeTempo } from '@/lib/device/tipos'

describe('RF-02 — confirmação de conexão em até 3,0 s', () => {
  it('resolve normalmente quando o dispositivo responde dentro do prazo', async () => {
    await expect(comLimiteDeTempo(Promise.resolve('Conectado'), 'sem resposta')).resolves.toBe(
      'Conectado',
    )
  })

  it('rejeita com ErroConexao quando o prazo de 3,0 s vence', async () => {
    vi.useFakeTimers()
    try {
      const promessa = comLimiteDeTempo(new Promise<string>(() => {}), 'Dispositivo sem resposta')
      const verificacao = expect(promessa).rejects.toBeInstanceOf(ErroConexao)
      await vi.advanceTimersByTimeAsync(3_001)
      await verificacao
    } finally {
      vi.useRealTimers()
    }
  })
})
