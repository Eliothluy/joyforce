# Governança do repositório JoyForce

Registro da profissionalização executada em 12/12/2026. Este arquivo é a evidência do que foi aplicado, do que depende de acesso ao GitHub e das divergências encontradas.

## 1. Auditoria inicial (antes de qualquer alteração)

Comandos executados: `git status --short`, `git fetch --all --tags --prune`, `git branch -avv`, `git tag --list --sort=-v:refname`, `git log --oneline --decorate --graph --all -30`, `git remote -v`, além de consultas públicas à API do GitHub (`/releases`, `/tags`, `/branches`, `/contents/.github/workflows`) e leitura de README, AGENTS.md, `package.json`, `prisma/schema.prisma`, `docs/DEPLOY-VERCEL.md` e `.gitignore`.

| Área | Situação encontrada | Risco |
|---|---|---|
| Histórico | 13 commits; 8 em Conventional Commits e 5 fora do padrão (`Initial commit`, `Add files via upload`, `Update README.md`, `atualizacao do aplicativo web joyforce...`, `foto do circuito e um progresso na p3`). | Rastreabilidade irregular. |
| Branches | Apenas `main` em `74ee35a`; API GitHub `"protected": false`. | Sem revisão obrigatória, sem verificações obrigatórias, sem bloqueio de force push/exclusão. |
| Tags/releases | `git tag --list` vazio; `/tags` e `/releases` retornam `[]`; `package.json` já dizia `0.1.0`. | Versionamento semântico não aplicado. |
| CI/CD | Nenhum `.github/workflows` (404 na API); sem scripts `test` ou `lint`. `npm run typecheck` e `npm run build` passavam localmente. | Qualidade dependia de execução manual. |
| Documentação | `AGENTS.md` afirma "docs-only repo, no code, build, test, lint, or CI", contrariando o monólito Next.js + Prisma de fato. `prisma/schema.prisma` citava "ERS (P2, v0.1)" apesar de existirem v1.0 e P3. README lista só um integrante e o professor como "a preencher". | Instruções e documentação desatualizadas. |
| Artefatos | JPEG `9e02c226-...jpeg` na raiz do repositório. | Organização; não foi removido para preservar trabalho existente. |
| Config GitHub | Repositório público, `default_branch: main`, homepage Vercel, sem licença, sem topics, sem templates de PR/issue, sem CODEOWNERS. | Processo informal. |
| Banco/deploy | `prisma db push` sem migrations versionadas; `.env` ignorado e `.env.example` versionado; deploy Vercel manual. | Mudanças de schema não versionadas junto ao código. |

Não foram usados `reset --hard`, `push --force`, reescrita de histórico nem exclusão de branches. Nenhuma alteração local ou remota foi descartada.

## 2. Aplicado

| Ação | Evidência |
|---|---|
| `staging` criada a partir de `main` e publicada com upstream | `origin/staging` em `74ee35a`; saída: `branch 'staging' set up to track 'origin/staging'` |
| `homologacao` criada a partir de `staging` e publicada com upstream | `origin/homologacao` em `74ee35a`; saída: `branch 'homologacao' set up to track 'origin/homologacao'` |
| `main` preservada como padrão e sem reescrita | API: `"default_branch": "main"`; `origin/HEAD -> origin/main` |
| Primeira tag anotada `v0.1.0` em `main` | `git tag --list --sort=-v:refname` → `v0.1.0`; `git push origin v0.1.0` confirmado |
| Coerência de versão | `package.json` → `"version": "0.1.0"` |
| CI de commits, testes e qualidade | `.github/workflows/ci.yml` (PRs e pushes nas três branches permanentes; `npm ci`, validação de commits, `npm run test:coverage`, typecheck, build e artefato de cobertura) |
| Verificador de Conventional Commits | `.github/scripts/check-commits.sh` (título do PR + intervalo `base..head`) |
| Release automatizado a partir de tags | `.github/workflows/release.yml` (valida ancestralidade em `main`, gera notas, marca `-rc.*` como pré-release) |
| Templates | `.github/pull_request_template.md`, `.github/ISSUE_TEMPLATE/bug_report.md`, `.github/ISSUE_TEMPLATE/feature_request.md` |
| Política de fluxo e commits | `docs/CONTRIBUTING.md` |
| Política de SemVer e releases | `docs/RELEASING.md` |
| Correção documental | Cabeçalho de `prisma/schema.prisma` passou a citar ERS v1.0 e P3 |
| Mudanças em branch temporária | `chore/governance-setup` — nenhum commit direto em `main`, `staging` ou `homologacao` |

Validações locais executadas no estado tagged: `npm run typecheck` (OK) e `npm run build` (OK, 7 páginas estáticas geradas, 21 rotas listadas).

**Camada de testes adicionada (12/12/2026):** Vitest 5 com `@vitest/coverage-v8`, scripts `test`, `test:watch` e `test:coverage`, configuração em `vitest.config.mts` (alias `@` → `src`, limites mínimos de cobertura) e 26 testes em `tests/` cobrindo T-01/RF-05 (fronteira inclusiva de TMAX, limiar, sentido negativo, estados, reinício), validações de cadastro/calibração/lote (RF-01/RF-03/RF-08), constantes da ERS e formatação pt-BR, além do prazo de 3,0 s da conexão (RF-02). Resultado local: **26/26 testes aprovados**, cobertura de 98,73% em declarações, 92,3% em desvios, 94,44% em funções e 98,66% em linhas. `npm audit --omit=dev --audit-level=high` ainda acusa vulnerabilidades em dependências de produção (principalmente Zod 3); a correção exige atualização com breaking change e está registrada como dívida técnica — não foi aplicada nesta entrega.

## 3. Pendente de acesso ao GitHub (sem token)

`gh auth status` reportou "You are not logged into any GitHub hosts" e não havia `GH_TOKEN`. Portanto não foi possível alterar configurações remotas. Com um token de escrita, execute:

```bash
# Proteção de main (revisão, CI, bloqueio de force push e exclusão)
gh api --method PUT repos/Eliothluy/joyforce/branches/main/protection --input - <<'JSON'
{
  "required_status_checks": {"strict": true, "contexts": ["Conventional Commits", "Testes unitários e cobertura", "Typecheck e build"]},
  "enforce_admins": true,
  "required_pull_request_reviews": {"required_approving_review_count": 1, "dismiss_stale_reviews": true},
  "restrictions": null,
  "allow_force_pushes": false,
  "allow_deletions": false
}
JSON

# Mesmo bloqueio de force push/exclusão para staging e homologacao
for br in staging homologacao; do
  gh api --method PUT "repos/Eliothluy/joyforce/branches/$br/protection" --input - <<'JSON'
{
  "required_status_checks": {"strict": true, "contexts": ["Conventional Commits", "Testes unitários e cobertura", "Typecheck e build"]},
  "enforce_admins": false,
  "required_pull_request_reviews": {"required_approving_review_count": 1, "dismiss_stale_reviews": true},
  "restrictions": null,
  "allow_force_pushes": false,
  "allow_deletions": false
}
JSON
done

# Configurações complementares (já aplicáveis sem reescrita)
gh repo edit Eliothluy/joyforce --default-branch main
gh repo edit Eliothluy/joyforce --add-topic "fisioterapia" --add-topic "reabilitacao" --add-topic "nextjs"
```

Após a aplicação, conferir com:

```bash
gh api repos/Eliothluy/joyforce/branches/main --jq '.protected'
gh api repos/Eliothluy/joyforce/branches/staging --jq '.protected'
gh api repos/Eliothluy/joyforce/branches/homologacao --jq '.protected'
```

Também fica pendente a confirmação do professor/equipe sobre: (a) atualizar `AGENTS.md` para refletir que o repositório contém código e CI; (b) preencher integrantes e professor no README; (c) mover o JPEG da raiz para `docs/`; (d) adotar migrations do Prisma em vez de `db push`. Esses pontos não foram alterados unilateralmente.

Atualização de 14/12/2026: o item (c) foi atendido por outro caminho. Com a chegada da pasta `hardware/`, o JPEG `9e02c226-...jpeg` saiu da raiz para `hardware/circuito/`, junto do firmware e das ferramentas de bancada, em vez de ir para `docs/`. O item (b) já aparece preenchido no README. Os itens (a) e (d) seguem pendentes; o (a) ficou mais defasado, porque o `AGENTS.md` ainda descreve o repositório como somente documentação e não lista `hardware/`.

## 4. Promoção das mudanças de governança

O pacote está em `chore/governance-setup`. Como não há token para abrir PRs, faça, quando houver acesso:

```text
chore/governance-setup ──PR──> staging ──PR──> homologacao ──PR──> main
```

Links para abertura:

- https://github.com/Eliothluy/joyforce/compare/staging...chore/governance-setup?expand=1
- https://github.com/Eliothluy/joyforce/compare/homologacao...staging?expand=1
- https://github.com/Eliothluy/joyforce/compare/main...homologacao?expand=1

A tag `v0.1.0` permanece em `74ee35a`; mudanças de governança entrarão em `v0.2.0` após o aceite. A **release no GitHub** de `v0.1.0` ainda não foi publicada: o workflow de release está nesta branch de governança e só passará a reagir a tags depois de promovido a `main`; sem token não foi possível criar a release pela API. A tag anotada, sim, já está publicada (`git ls-remote` confirma o objeto `94208e7` apontando para `74ee35a`).

## 5. Observações sobre a solicitação original

A missão recebida foi truncada no item 4 (`docs: atualiza...`). Por decisão registrada, segui o escopo recebido e tratei os itens ausentes como boas práticas: Conventional Commits, CI, templates e governança remota documentada. Nenhuma versão foi criada "artificialmente": `v0.1.0` reflete o estado real de `main`, validado localmente.
