import { describe, expect, it } from 'vitest'
import {
  checksumValido,
  checksumXor,
  criarDivisorDeLinhas,
  interpretarLinha,
  valorNaDirecao,
} from '@/lib/device/protocolo-joyforce'

/** Monta a linha como o sendSample() do firmware: a soma é calculada antes de o campo existir. */
function linhaDeAmostra(t: number, x: number, y: number, soma?: string): string {
  const corpo = `{"t":${t},"x":${x},"y":${y},"f":null,`
  const digito = soma ?? checksumXor(corpo).toString(16).toUpperCase().padStart(2, '0')
  return `${corpo}"c":"${digito}"}`
}

describe('protocolo do firmware — soma de verificação (campo "c")', () => {
  it('calcula o XOR de todos os bytes do texto', () => {
    expect(checksumXor('')).toBe(0)
    expect(checksumXor('AB')).toBe(0x41 ^ 0x42)
    // Valor conferido à parte, no corpo que o sendSample() do firmware monta.
    expect(checksumXor('{"t":12345,"x":-312,"y":874,"f":null,')).toBe(0x64)
  })

  it('aceita a linha cuja soma confere', () => {
    expect(checksumValido(linhaDeAmostra(12345, -312, 874))).toBe(true)
  })

  it('aceita a soma em letras minúsculas', () => {
    // A soma deste corpo é 6D; o firmware escreve em maiúsculas.
    expect(checksumValido('{"t":100,"x":-5,"y":7,"f":null,"c":"6d"}')).toBe(true)
    expect(checksumValido('{"t":100,"x":-5,"y":7,"f":null,"c":"6D"}')).toBe(true)
  })

  it('recusa a linha com a soma trocada', () => {
    expect(checksumValido(linhaDeAmostra(12345, -312, 874, '5A'))).toBe(false)
  })

  it('recusa a linha sem o campo "c"', () => {
    expect(checksumValido('{"t":12345,"x":-312,"y":874,"f":null}')).toBe(false)
  })

  it('recusa quando o campo "c" não tem dois dígitos hexadecimais', () => {
    expect(checksumValido(linhaDeAmostra(1, 2, 3, 'ZZ'))).toBe(false)
    expect(checksumValido('{"t":1,"x":2,"y":3,"f":null,"c":"5"}')).toBe(false)
  })
})

describe('protocolo do firmware — interpretação de uma linha', () => {
  it('reconhece uma amostra válida', () => {
    expect(interpretarLinha(linhaDeAmostra(12345, -312, 874))).toEqual({
      tipo: 'amostra',
      t: 12345,
      x: -312,
      y: 874,
    })
  })

  it('tolera a linha terminada em CRLF', () => {
    expect(interpretarLinha(`${linhaDeAmostra(20, 5, 6)}\r`)).toEqual({ tipo: 'amostra', t: 20, x: 5, y: 6 })
  })

  it('devolve null para linha vazia ou só com espaços', () => {
    expect(interpretarLinha('')).toBeNull()
    expect(interpretarLinha('  \t ')).toBeNull()
  })

  it('recusa a amostra cuja soma não confere', () => {
    const linha = linhaDeAmostra(12345, -312, 874, '00')
    expect(interpretarLinha(linha)).toEqual({ tipo: 'invalida', motivo: 'checksum', texto: linha })
  })

  it('recusa amostra com a soma certa mas valor fora da faixa do firmware', () => {
    expect(interpretarLinha(linhaDeAmostra(1, 1001, 0))?.tipo).toBe('invalida')
    expect(interpretarLinha(linhaDeAmostra(1, 0, -1001))?.tipo).toBe('invalida')
    expect(interpretarLinha(linhaDeAmostra(1, 1000, -1000))).toMatchObject({ tipo: 'amostra' })
  })

  it('recusa amostra com t negativo ou quebrado', () => {
    expect(interpretarLinha(linhaDeAmostra(-1, 0, 0))?.tipo).toBe('invalida')
    expect(interpretarLinha(linhaDeAmostra(1.5, 0, 0))?.tipo).toBe('invalida')
  })

  it('recusa amostra com campo que não é número', () => {
    const corpo = '{"t":10,"x":null,"y":5,"f":null,'
    const linha = `${corpo}"c":"${checksumXor(corpo).toString(16).toUpperCase().padStart(2, '0')}"}`
    expect(interpretarLinha(linha)).toEqual({ tipo: 'invalida', motivo: 'campos', texto: linha })
  })

  it('reconhece a resposta ao HELLO do firmware 1.2.0', () => {
    const linha = '{"id":"JF-1A2B","fw":"1.2.0","fs":false,"amax":[45,45],"imu":true,"ori":[0,1,1]}'
    expect(interpretarLinha(linha)).toEqual({ tipo: 'hello', id: 'JF-1A2B', fw: '1.2.0', temSensor: true })
  })

  it('marca como sem sensor a resposta ao HELLO com imu false', () => {
    expect(interpretarLinha('{"id":"JF-1A2B","fw":"1.2.0","fs":false,"amax":[45,45],"imu":false,"ori":[0,1,1]}')).toEqual(
      { tipo: 'hello', id: 'JF-1A2B', fw: '1.2.0', temSensor: false },
    )
  })

  it('considera com sensor a resposta de um firmware antigo, que não informa imu', () => {
    expect(interpretarLinha('{"id":"JF-1A2B","fw":"1.0.0"}')).toEqual({
      tipo: 'hello',
      id: 'JF-1A2B',
      fw: '1.0.0',
      temSensor: true,
    })
  })

  it('reconhece a linha de boot', () => {
    expect(
      interpretarLinha('{"boot":"JoyForce","fw":"1.2.0","imu":true,"addr":"0x68","who":"0x68","montagem":"em pe, eixo X para cima","ori":[0,1,1]}'),
    ).toEqual({ tipo: 'boot' })
  })

  it('reconhece a confirmação de um comando', () => {
    expect(interpretarLinha('{"ack":"ZERO"}')).toEqual({ tipo: 'ack', comando: 'ZERO' })
    expect(interpretarLinha('{"ack":"ORI","ori":[1,1,-1]}')).toEqual({ tipo: 'ack', comando: 'ORI' })
  })

  it('reconhece o erro reportado pelo dispositivo', () => {
    expect(interpretarLinha('{"err":"comando desconhecido: X"}')).toEqual({
      tipo: 'erro',
      mensagem: 'comando desconhecido: X',
    })
  })

  it('trata como informativa a linha que não pede ação', () => {
    expect(interpretarLinha('{"status":"aguardando HELLO","imu":true}')).toEqual({ tipo: 'informativa' })
    expect(interpretarLinha('{"i2c":["0x68"]}')).toEqual({ tipo: 'informativa' })
  })

  it('marca como ilegível o texto que não é JSON, guardando o texto', () => {
    const linha = 'rst:0x1 (POWERON_RESET),boot:0x3 (DOWNLOAD_BOOT(UART0/UART1/SDIO_REI_REO_V2))'
    expect(interpretarLinha(linha)).toEqual({ tipo: 'invalida', motivo: 'ilegivel', texto: linha })
  })

  it('marca como ilegível o JSON quebrado', () => {
    expect(interpretarLinha('{"t":12345,"x":-312,')).toMatchObject({ tipo: 'invalida', motivo: 'ilegivel' })
  })

  it('marca como ilegível o JSON que não é um objeto', () => {
    expect(interpretarLinha('[1,2,3]')).toMatchObject({ tipo: 'invalida', motivo: 'ilegivel' })
  })

  it('não trata como resposta ao HELLO o objeto sem identificação em texto', () => {
    expect(interpretarLinha('{"id":7,"fw":"1.2.0"}')).toEqual({ tipo: 'informativa' })
  })
})

describe('valor na direção do exercício', () => {
  it('usa y para frente e trás, com o movimento na direção lendo positivo', () => {
    expect(valorNaDirecao(10, 200, 'FRENTE')).toBe(200)
    expect(valorNaDirecao(10, 200, 'TRAS')).toBe(-200)
  })

  it('usa x para os desvios laterais, com o movimento na direção lendo positivo', () => {
    expect(valorNaDirecao(150, 10, 'DIREITA')).toBe(150)
    expect(valorNaDirecao(150, 10, 'ESQUERDA')).toBe(-150)
  })
})

describe('divisor de linhas da USB', () => {
  it('junta os pedaços de uma linha cortada no meio', () => {
    const divisor = criarDivisorDeLinhas()
    expect(divisor.push('{"t":12')).toEqual([])
    expect(divisor.push('345,"x":-312,"y":874,"f":null,"c":"64"}\n{"t":1')).toHaveLength(1)
    expect(divisor.push('365,"x":1,"y":2,"f":null,"c":"00"}\n')).toHaveLength(1)
  })

  it('devolve as linhas completas de um pedaço só', () => {
    const divisor = criarDivisorDeLinhas()
    expect(divisor.push('a\nb\n\nc\n')).toEqual(['a', 'b', '', 'c'])
  })

  it('descarta o texto sem quebra de linha que passou do limite, até o fim dele', () => {
    const divisor = criarDivisorDeLinhas(8)
    expect(divisor.push('lixo sem quebra')).toEqual([])
    // O rabo do lixo não vira "linha", mesmo chegando em pedaços.
    expect(divisor.push(' e que continua')).toEqual([])
    expect(divisor.push(' chegando\n{"t":1}\n')).toEqual(['{"t":1}'])
  })

  it('mantém a linha em curso que ainda cabe no limite', () => {
    const divisor = criarDivisorDeLinhas(8)
    expect(divisor.push('abc')).toEqual([])
    expect(divisor.push('defg\n')).toEqual(['abcdefg'])
  })

  it('descarta o que estava pendente ao reiniciar, inclusive o estado de descarte', () => {
    const divisor = criarDivisorDeLinhas(4)
    divisor.push('pela metade')
    divisor.reiniciar()
    expect(divisor.push('}\n')).toEqual(['}'])
  })
})
