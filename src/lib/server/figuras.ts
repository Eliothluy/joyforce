/**
 * Jogo de formar figuras: registro e leitura das figuras completas de uma
 * sessão. Mesmas regras de escopo do restante da API — sessão de outro
 * fisioterapeuta (ou inexistente) é 404, nunca 403.
 */
import type { FiguraConcluida } from '@prisma/client'
import type { FiguraConcluidaDTO, FiguraCreateInput } from '@/lib/domain/contratos'
import { ErroApi, gerarId } from './http'
import { prisma } from './prisma'

export function mapearFigura(figura: FiguraConcluida): FiguraConcluidaDTO {
  return {
    id: figura.id,
    sessaoId: figura.sessaoId,
    ordem: figura.ordem,
    figura: figura.figura,
    tempoMs: figura.tempoMs,
    precisao: figura.precisao,
    cobertura: figura.cobertura,
    alcanceUnidades: figura.alcanceUnidades,
    tolerancia: figura.tolerancia,
    criadoEm: figura.criadoEm.toISOString(),
  }
}

/** POST /api/sessoes/:id/figuras — só com a sessão EM_ANDAMENTO (409 fora disso). */
export async function registrarFigura(
  usuarioId: string,
  sessaoId: string,
  entrada: FiguraCreateInput,
): Promise<FiguraConcluidaDTO> {
  const sessao = await prisma.sessao.findFirst({
    where: { id: sessaoId, paciente: { criadoPorId: usuarioId } },
    select: { status: true },
  })
  if (!sessao) {
    throw new ErroApi(404, { erro: 'Sessão não encontrada.' })
  }
  if (sessao.status !== 'EM_ANDAMENTO') {
    throw new ErroApi(409, { erro: 'Só é possível registrar figuras com a sessão em andamento.' })
  }

  const criada = await prisma.$transaction(async (tx) => {
    const maiorOrdem = await tx.figuraConcluida.aggregate({
      where: { sessaoId },
      _max: { ordem: true },
    })
    return tx.figuraConcluida.create({
      data: {
        id: gerarId('fig'),
        sessaoId,
        ordem: (maiorOrdem._max.ordem ?? 0) + 1,
        figura: entrada.figura,
        tempoMs: entrada.tempoMs,
        precisao: entrada.precisao,
        cobertura: entrada.cobertura,
        alcanceUnidades: entrada.alcanceUnidades,
        tolerancia: entrada.tolerancia,
      },
    })
  })
  return mapearFigura(criada)
}

/**
 * Figuras da sessão, em ordem. Se a tabela ainda não existir no banco (schema
 * não aplicado com `db push`), registra o erro e devolve lista vazia: a tela de
 * resultado continua funcionando, só sem a seção de figuras.
 */
export async function listarFigurasDaSessao(
  usuarioId: string,
  sessaoId: string,
): Promise<FiguraConcluidaDTO[]> {
  try {
    const figuras = await prisma.figuraConcluida.findMany({
      where: { sessaoId, sessao: { paciente: { criadoPorId: usuarioId } } },
      orderBy: { ordem: 'asc' },
    })
    return figuras.map(mapearFigura)
  } catch (erro) {
    console.error('[figuras] não foi possível listar as figuras da sessão:', erro)
    return []
  }
}
