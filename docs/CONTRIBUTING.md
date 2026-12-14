# Contribuindo para o JoyForce

Este documento define o fluxo de desenvolvimento adotado pela Equipe 1. Ele complementa a ERS v1.0 e o P3; não altera IDs, limiares nem requisitos.

## 1. Branches permanentes

| Branch | Papel | Como recebe mudanças |
|---|---|---|
| `main` | Produção e referência de releases oficiais. | Somente PR aprovado a partir de `homologacao` (ou `hotfix/*`); CI obrigatório; force push e exclusão bloqueados. |
| `staging` | Integração técnica de funcionalidades. | PR de `feature/*`, `fix/*`, `docs/*`, `refactor/*` ou `chore/*`; CI obrigatório. |
| `homologacao` | Validação funcional e aceite dos critérios. | PR a partir de `staging`; registra o resultado do aceite; promoção para `main` por PR aprovado. |

`main` permanece como branch padrão. Nenhuma branch permanente é excluída ou reescrita.

## 2. Branches temporárias

Use exatamente um destes prefixos:

```text
feature/nome-da-funcionalidade
fix/nome-da-correcao
hotfix/nome-da-correcao-urgente
docs/nome-da-documentacao
refactor/nome-da-refatoracao
chore/nome-da-tarefa
```

Fluxo padrão:

```text
feature/* ──> staging ──> homologacao ──> main
```

Correção urgente em produção: crie `hotfix/*` a partir de `main`, abra PR para `main`, publique a release corretiva e depois sincronize `staging` e `homologacao` com `main` via PR — sem force push.

> Regra prática: nunca desenvolva diretamente em `main`, `staging` ou `homologacao`. A exceção registrada foi o commit bootstrap de governança, feito em `chore/governance-setup` justamente para respeitar essa regra.

## 3. Conventional Commits

Formato: `tipo(escopo opcional): descrição no imperativo`.

Tipos aceitos pelo verificador em `.github/scripts/check-commits.sh`:
`feat`, `fix`, `docs`, `chore`, `refactor`, `style`, `test`, `perf`, `build`, `ci`, `revert`.

Exemplos:

```text
feat: adiciona cadastro de pacientes
feat(api): expõe comparação de avaliações
fix: corrige validação de sessão
docs: atualiza guia de release
chore: configura proteção de branches
refactor(db): separa repositório de avaliações
test: cobre tabela T-01
ci: adiciona workflow de typecheck
```

Mudanças incompatíveis usam `!` antes dos dois-pontos, por exemplo `feat(api)!: troca formato do token`. O título do PR precisa seguir o mesmo padrão. O workflow `CI` rejeita títulos e commits fora do padrão.

## 4. Verificação local antes do PR

```bash
npm ci
npm run typecheck
npm run test:coverage
npm run build
git diff --check
```

Os testes ficam em `tests/` e usam Vitest. A cobertura é apurada sobre os módulos de domínio e de dispositivo que não dependem de banco (`maquina-repeticao.ts`, `protocolo-joyforce.ts`, `dispositivo-joyforce.ts`, `fonte-da-sessao.ts`, `tipos.ts`, `constantes.ts`, `contratos.ts`) com limites mínimos de 80% em linhas/funções/declarações e 75% em desvios. O adaptador Web Serial é exercitado contra uma porta que imita o firmware, em `tests/apoio/porta-joyforce-simulada.ts`: se o protocolo do dispositivo mudar, essa porta precisa acompanhar. A pasta `hardware/` não entra no build nem nos imports do site, então uma mudança nela não exige teste aqui e o site não deve ler arquivos dela. O workflow `.github/workflows/ci.yml` repete commits, testes, typecheck e build em toda PR e em todo push nas branches permanentes, e anexa o relatório de cobertura como artefato. Variáveis `DATABASE_URL` e `AUTH_SECRET` no CI são valores fictícios usados apenas por `prisma generate`.

## 5. Checklist da PR

1. Destino correto conforme o fluxo da seção 2.
2. Título e commits em Conventional Commits.
3. CI verde.
4. Tabela do template preenchida.
5. Documentação afetada atualizada (README, `docs/`, `IA.md` e `LIMITACOES.md` quando aplicável).
6. Nenhum ID ou limiar da ERS v1.0 alterado sem registro.

## 6. Versionamento

Releases são feitas somente a partir de `main`, com tags anotadas `vMAJOR.MINOR.PATCH`. Regras detalhadas em [`RELEASING.md`](./RELEASING.md).
