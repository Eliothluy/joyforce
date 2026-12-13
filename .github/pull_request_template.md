## O que mudou

<!-- Descreva o comportamento observável e por quê. -->

## Tipo de mudança

- [ ] `feat` — nova funcionalidade compatível
- [ ] `fix` — correção compatível
- [ ] `docs` — documentação
- [ ] `refactor` / `chore` / `test` / `ci` — manutenção

## Fluxo de branches

- [ ] A origem e o destino seguem o fluxo: `feature|fix|docs|refactor|chore/* → staging → homologacao → main`
- [ ] Correção urgente em produção usa `hotfix/*` a partir de `main` e é sincronizada depois

## Checklist

- [ ] Título do PR e commits seguem Conventional Commits
- [ ] `npm run typecheck` passa
- [ ] `npm run test:coverage` passa e a cobertura atende aos limites
- [ ] `npm run build` passa
- [ ] IDs e limiares da ERS v1.0 foram preservados quando aplicável
- [ ] `IA.md` recebeu entrada datada quando houve apoio de IA
- [ ] `LIMITACOES.md` atualizado se algo ficou incompleto
