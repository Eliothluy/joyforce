# joyforce

Repositório para o trabalho de engenharia de software 2026.4, na Universidade Federal do Pará.

## 🎯 Problema

Pessoas com dificuldades motoras no braço abandonam a fisioterapia por falta de estímulo e por não enxergarem progresso. O tratamento é repetitivo, cansativo e o paciente não sabe se está melhorando, o que derruba a aderência.

## 👥 Usuários

1. **Paciente com dificuldade motora no braço** — usuário principal, faz as sessões em casa/clínica.
2. **Fisioterapeuta** — acompanha a evolução e ajusta o plano.
3. **Gestor/dono de clínica-hospital** *(stakeholder indireto)* — visualiza aderência agregada, não usa o fluxo diário.

## 💡 Proposta de Valor

Transformar esforço invisível em progresso visível: o sistema captura os movimentos do hardware no braço e mostra, em linguagem simples, o quanto o paciente evoluiu em amplitude, repetições e constância semana a semana — motivando a continuar e dando ao fisio dados objetivos.

## 🔄 Fluxo Único

1. Paciente veste o hardware (real) no braço e abre a sessão do dia → 2. Executa os movimentos guiados (dados reais do hardware) → 3. Vê resultado imediato da sessão + evolução semanal → 4. Fisioterapeuta revisa o painel de evolução.

## O que Ficou de Fora (Fora do Escopo) — Obrigatório

- Validação clínica formal / certificação médica do hardware (protótipo real em uso, sem certificação nesta etapa).
- Diagnóstico automático ou prescrição de tratamento pelo sistema.
- Suporte a outras partes do corpo (perna, ombro, mão fina) — só braço.
- Gamificação completa, ranking social, multiplayer.
- IA preditiva / prognóstico de recuperação.
- Integração com prontuário eletrônico, SUS, convênios ou faturamento.
- App mobile nativo com offline + notificações avançadas.
- Painel gerencial completo para donos de hospitais (só visão agregada simples, se houver).
- Certificação médica / LGPD completa para produção (só boas práticas básicas no protótipo).

## Integrantes e Professor

> Todos como colaboradores do repositório.

- Integrantes:**Bárbara Vitória das Neves Cecim - barbaracecim

- Professor: _a preencher (nome + username GitHub)_

Para adicionar colaboradores: GitHub → Settings → Collaborators and teams → Add people.

## Governança e contribuição

Versão oficial atual: `v0.1.0` (`package.json` `0.1.0`). Branches permanentes: `main` (produção), `staging` (integração) e `homologacao` (aceite). Registro completo em [`docs/GOVERNANCA.md`](./docs/GOVERNANCA.md).

### Auditoria inicial (12/12/2026)

- 13 commits: 8 em Conventional Commits e 5 fora do padrão (`Initial commit`, `Add files via upload`, `Update README.md`, `atualizacao do aplicativo web joyforce...`, `foto do circuito e um progresso na p3`).
- Apenas `main` (`74ee35a`), desprotegida; nenhuma tag, nenhuma release e nenhum `.github/workflows`.
- `AGENTS.md` afirmava "docs-only repo, no code, build, test, lint, or CI", contrariando o monólito Next.js + Prisma; `prisma/schema.prisma` citava ERS v0.1 apesar de existirem v1.0 e P3; um `.jpeg` ficou solto na raiz.
- `npm run typecheck` e `npm run build` passavam localmente.
- Não houve `reset --hard`, `push --force`, reescrita de histórico nem exclusão de branches. Nenhuma alteração existente foi descartada.

### Ações aplicadas

| Ação | Resultado |
|---|---|
| `staging` a partir de `main` | Publicada como `origin/staging`, com upstream configurado |
| `homologacao` a partir de `staging` | Publicada como `origin/homologacao`, com upstream configurado |
| `main` preservada | Continua como branch padrão (`origin/HEAD → origin/main`), sem reescrita |
| Primeira versão oficial | Tag anotada `v0.1.0` em `74ee35a`, publicada; coerente com `package.json` |
| CI | `.github/workflows/ci.yml`: valida commits, roda `npm ci`, `npm run test:coverage`, `npm run typecheck` e `npm run build` em PRs e pushes nas três branches permanentes, anexando o relatório de cobertura |
| Release | `.github/workflows/release.yml`: exige que a tag esteja em `main`, gera notas e marca `-rc.*` como pré-release |
| Padronização | `.github/scripts/check-commits.sh`, `.github/pull_request_template.md` e templates de issue |
| Documentação | `docs/CONTRIBUTING.md`, `docs/RELEASING.md`, `docs/GOVERNANCA.md`; README atualizado; cabeçalho do Prisma corrigido para ERS v1.0/P3 |
| Disciplina de branch | Mudanças em `chore/governance-setup` (`d570709`, `b34aa5f`) — nenhum commit direto em branch permanente |

### Validações executadas

- `npm run typecheck`, `npm run build`, `npm ci --dry-run`, `git diff --check` — todos OK.
- `npm run test:coverage` — 26 testes aprovados; cobertura de 98,73% em declarações, 92,3% em desvios, 94,44% em funções e 98,66% em linhas (limites: 80/75/80/80).
- Testes em `tests/` com Vitest: T-01/RF-05, cadastro/calibração/lote, constantes da ERS e prazo de conexão RF-02. CI executa testes, typecheck e build e anexa o relatório de cobertura.
- YAML dos workflows parseado com PyYAML; `bash -n` no verificador de commits — OK.
- Verificador aprovou títulos válidos e rejeitou `foto do circuito`; intervalo `main..HEAD` passou.
- `git ls-remote --heads --tags origin` confirma as 4 branches e a tag anotada `v0.1.0` apontando para `74ee35a`.

### Fluxo e pendências

```text
feature|fix|docs|refactor|chore/* → staging → homologacao → main
hotfix/* (a partir de main) → main → sincroniza staging e homologacao
```

Regras em [`docs/CONTRIBUTING.md`](./docs/CONTRIBUTING.md) e SemVer em [`docs/RELEASING.md`](./docs/RELEASING.md).

- **Branch protection:** como `gh` não estava autenticado e não havia `GH_TOKEN`, não foi possível aplicar proteção remota; os comandos prontos estão em `docs/GOVERNANCA.md`.
- **Release do GitHub:** a tag `v0.1.0` está publicada, mas as notas de release ficam pendentes até o workflow ser promovido a `main`.
- **PRs de promoção:** `chore/governance-setup → staging → homologacao → main`; links em `docs/GOVERNANCA.md`.
- **Dívida técnica:** `npm audit --omit=dev --audit-level=high` aponta vulnerabilidades em dependências de produção (principalmente Zod 3); corrigir exige atualização com breaking change.
- **A decidir pela equipe/professor:** atualizar `AGENTS.md`, preencher integrantes e professor no README, mover o JPEG da raiz para `docs/` e migrar `prisma db push` para migrations versionadas.

## Modelagem UML (P3)

- Documento consolidado: [`docs/P3_Equipe01_Modelos.md`](./docs/P3_Equipe01_Modelos.md)
- Diagramas (fontes `.mmd` e imagens `.png`/`.svg`): [`docs/modelos/`](./docs/modelos/)
- Decisão arquitetural ADR 0001: [`docs/adr/0001-arquitetura.md`](./docs/adr/0001-arquitetura.md)

## Limitações

Ver [`LIMITACOES.md`](./LIMITACOES.md).

## Uso de IA

Ver [`IA.md`](./IA.md).
