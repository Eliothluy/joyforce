/**
 * Protocolo do firmware do JoyForce (ESP32 + MPU-6050, versão 1.2.0).
 *
 * A fonte da verdade é o firmware versionado em
 * `hardware/firmware/joyforce_fw/joyforce_fw.ino`. Este módulo é a única parte
 * do site que conhece o formato das linhas; não toca em Web Serial nem em DOM,
 * então roda igual no navegador e nos testes.
 *
 * Transporte: USB serial a 115200 baud, uma mensagem JSON por linha ("\n").
 *
 *   navegador → dispositivo    HELLO | ZERO | STOP | ORI
 *   dispositivo → navegador    {"id":"JF-1A2B","fw":"1.2.0",...}      resposta ao HELLO
 *                               {"t":12345,"x":-312,"y":874,"f":null,"c":"5A"}
 *                                                                    amostra, a 50 Hz
 *                               {"boot":...} {"status":...} {"ack":...} {"err":...}
 *
 * `x` é o desvio lateral e `y` a flexão-extensão, de −1000 a +1000 (±1000
 * equivale a ±45° de inclinação). `c` é o XOR dos bytes da linha até a vírgula
 * que antecede `"c":"`. As linhas sem `t` (boot, status, ack, err) não são
 * amostras.
 */
import type { Direcao } from '@/lib/domain/contratos'

/** Valor máximo, em módulo, de `x` e `y` (o firmware limita a saída a ±1000). */
const LIMITE_UNIDADES = 1000

/** Leitura bruta de uma amostra: `t` em ms (relógio do ESP32), `x`/`y` em unidades. */
export type AmostraJoyForce = { t: number; x: number; y: number }

/** Identificação devolvida pelo dispositivo ao receber HELLO. */
export type InfoJoyForce = { id: string; fw: string; temSensor: boolean }

export type MensagemJoyForce =
  | ({ tipo: 'amostra' } & AmostraJoyForce)
  | ({ tipo: 'hello' } & InfoJoyForce)
  | { tipo: 'boot' }
  | { tipo: 'ack'; comando: string }
  | { tipo: 'erro'; mensagem: string }
  /** JSON válido que não é amostra nem mensagem conhecida (ex.: `status`). */
  | { tipo: 'informativa' }
  | {
      tipo: 'invalida'
      /** `ilegivel`: não é JSON; `checksum`: soma não confere; `campos`: valores fora do esperado. */
      motivo: 'ilegivel' | 'checksum' | 'campos'
      texto: string
    }

/** XOR de todos os bytes do texto (a saída do firmware é ASCII). */
export function checksumXor(texto: string): number {
  let resultado = 0
  for (let indice = 0; indice < texto.length; indice += 1) {
    resultado ^= texto.charCodeAt(indice)
  }
  return resultado
}

/** Confere o campo `c` de uma linha de amostra, como o firmware o calcula. */
export function checksumValido(linha: string): boolean {
  const inicioDoCampo = linha.lastIndexOf('"c":"')
  if (inicioDoCampo < 0) return false
  const digito = linha.slice(inicioDoCampo + 5, inicioDoCampo + 7)
  if (!/^[0-9A-Fa-f]{2}$/.test(digito)) return false
  return checksumXor(linha.slice(0, inicioDoCampo)) === Number.parseInt(digito, 16)
}

function ehRegistro(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor)
}

function ehNumero(valor: unknown): valor is number {
  return typeof valor === 'number' && Number.isFinite(valor)
}

/**
 * Interpreta uma linha recebida do dispositivo. Devolve null para linha vazia.
 * O resultado diz sempre o que fazer com a linha: amostra, evento ou lixo.
 */
export function interpretarLinha(bruta: string): MensagemJoyForce | null {
  // O firmware termina em "\n"; aceita "\r\n" para o caso de outro terminal no caminho.
  const linha = bruta.endsWith('\r') ? bruta.slice(0, -1) : bruta
  if (linha.trim() === '') return null

  let json: unknown
  try {
    json = JSON.parse(linha)
  } catch {
    return { tipo: 'invalida', motivo: 'ilegivel', texto: linha }
  }
  if (!ehRegistro(json)) return { tipo: 'invalida', motivo: 'ilegivel', texto: linha }

  if ('t' in json) {
    const { t, x, y } = json
    if (!checksumValido(linha)) return { tipo: 'invalida', motivo: 'checksum', texto: linha }
    if (
      !ehNumero(t) ||
      !ehNumero(x) ||
      !ehNumero(y) ||
      !Number.isInteger(t) ||
      t < 0 ||
      Math.abs(x) > LIMITE_UNIDADES ||
      Math.abs(y) > LIMITE_UNIDADES
    ) {
      return { tipo: 'invalida', motivo: 'campos', texto: linha }
    }
    return { tipo: 'amostra', t, x, y }
  }

  // Resposta ao HELLO: traz identificação e versão; `imu` false = sem sensor.
  const { id, fw, imu, ack, err } = json
  if (typeof id === 'string' && typeof fw === 'string') {
    return { tipo: 'hello', id, fw, temSensor: imu !== false }
  }
  if ('boot' in json) return { tipo: 'boot' }
  if (typeof ack === 'string') return { tipo: 'ack', comando: ack }
  if (typeof err === 'string') return { tipo: 'erro', mensagem: err }
  return { tipo: 'informativa' }
}

/**
 * Quanto a amostra avança na direção do exercício. Convenção da bancada
 * (`hardware/ferramentas/bancada-joyforce.html`), igual à do firmware:
 * x = desvio lateral, y = flexão-extensão. Um movimento na direção do
 * exercício lê positivo.
 */
export function valorNaDirecao(x: number, y: number, direcao: Direcao): number {
  switch (direcao) {
    case 'FRENTE':
      return y
    case 'TRAS':
      return -y
    case 'DIREITA':
      return x
    case 'ESQUERDA':
      return -x
  }
}

/**
 * Junta os pedaços de texto que chegam pela USB e devolve as linhas completas.
 * A USB corta o texto em qualquer ponto, inclusive no meio de uma amostra.
 */
export function criarDivisorDeLinhas(limitePendente = 4096) {
  let pendente = ''
  /** A linha em curso é lixo (passou do limite): tudo que ainda vier dela é jogado fora. */
  let descartando = false
  return {
    push(textoRecebido: string): string[] {
      let texto = textoRecebido
      if (descartando) {
        const quebra = texto.indexOf('\n')
        if (quebra < 0) return []
        texto = texto.slice(quebra + 1)
        descartando = false
      }
      pendente += texto
      const linhas = pendente.split('\n')
      pendente = linhas.pop() ?? ''
      if (pendente.length > limitePendente) {
        pendente = ''
        descartando = true
      }
      return linhas
    },
    reiniciar(): void {
      pendente = ''
      descartando = false
    },
  }
}
