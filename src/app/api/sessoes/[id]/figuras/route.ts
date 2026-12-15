/**
 * GET  /api/sessoes/:id/figuras — FiguraConcluidaDTO[] da sessão (vazio se não houver).
 * POST /api/sessoes/:id/figuras — registra uma figura completa no jogo de
 * formar figuras. Exige a sessão EM_ANDAMENTO (409 fora disso); 404 fora do escopo.
 */
import { figuraCreateSchema } from '@/lib/domain/contratos'
import { lerCorpo, requireUsuario, respostaErro } from '@/lib/server/http'
import { listarFigurasDaSessao, registrarFigura } from '@/lib/server/figuras'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const usuario = await requireUsuario()
    const { id } = await params
    return Response.json(await listarFigurasDaSessao(usuario.id, id))
  } catch (erro) {
    return respostaErro(erro)
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const usuario = await requireUsuario()
    const { id } = await params
    const entrada = await lerCorpo(request, figuraCreateSchema)
    const figura = await registrarFigura(usuario.id, id, entrada)
    return Response.json(figura, { status: 201 })
  } catch (erro) {
    return respostaErro(erro)
  }
}
