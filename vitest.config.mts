import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    clearMocks: true,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary', 'html'],
      // Apenas módulos de domínio/dispositivo que não dependem de banco: a API
      // seria coberta por testes de integração em uma etapa posterior. O adaptador
      // Web Serial é exercitado contra uma porta que imita o firmware
      // (tests/apoio/porta-joyforce-simulada.ts).
      include: [
        'src/lib/device/maquina-repeticao.ts',
        'src/lib/device/protocolo-joyforce.ts',
        'src/lib/device/dispositivo-joyforce.ts',
        'src/lib/device/fonte-da-sessao.ts',
        'src/lib/device/tipos.ts',
        'src/lib/domain/constantes.ts',
        'src/lib/domain/contratos.ts',
      ],
      thresholds: { lines: 80, functions: 80, branches: 75, statements: 80 },
    },
  },
})
