import { notFound, redirect } from 'next/navigation'
import { obterUsuarioAtual } from '@/lib/server/auth'
import { obterNomePaciente, obterSessaoDetalhe } from '@/lib/server/consultas'
import { listarFigurasDaSessao } from '@/lib/server/figuras'
import { JogoFiguras } from './jogo-figuras'

/** Jogo de formar figuras: modo da sessão em andamento (kiosk, como a execução). */
export default async function PaginaJogoFiguras({ params }: { params: Promise<{ id: string }> }) {
  const usuario = await obterUsuarioAtual()
  if (!usuario) return null

  const { id } = await params
  const detalhe = await obterSessaoDetalhe(usuario.id, id)
  if (!detalhe) notFound()
  if (detalhe.sessao.status === 'CONCLUIDA') redirect(`/sessao/${id}/resultado`)
  if (detalhe.sessao.status === 'PREPARANDO') redirect(`/sessao/${id}/preparar`)
  if (detalhe.sessao.status === 'ABORTADA') redirect(`/fisio/pacientes/${detalhe.sessao.pacienteId}`)

  const [pacienteNome, figuras] = await Promise.all([
    obterNomePaciente(usuario.id, detalhe.sessao.pacienteId),
    listarFigurasDaSessao(usuario.id, id),
  ])

  return (
    <JogoFiguras
      sessao={detalhe.sessao}
      exercicio={detalhe.exercicio}
      pacienteNome={pacienteNome}
      figurasIniciais={figuras}
    />
  )
}
