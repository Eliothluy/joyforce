# Processo de release — Semantic Versioning

## 1. Formato

```text
vMAJOR.MINOR.PATCH
```

- **MAJOR:** mudança incompatível (por exemplo, troca do contrato da API ou do modelo de dados sem compatibilidade).
- **MINOR:** funcionalidade nova e compatível.
- **PATCH:** correção ou melhoria compatível.

Enquanto `MAJOR` for `0`, o projeto está em fase de desenvolvimento: `MINOR` pode introduzir mudanças que ainda não são consideradas estáveis. A versão de `package.json` deve sempre refletir a última versão oficial (ou a RC em preparação).

## 2. Regras

1. Toda versão oficial possui **uma tag Git anotada**.
2. Tags não são reutilizadas nem sobrescritas; se uma tag errada foi publicada, crie a correção com outro número de PATCH.
3. Release oficial nasce de `main` e passa por `homologacao` antes da promoção.
4. Versão candidata usa `-rc.N` (ex.: `v0.2.0-rc.1`) e é publicada como **pré-release** no GitHub.
5. Toda release possui descrição das alterações (o workflow `Release` gera notas a partir dos commits).

## 3. Procedimento

1. Conferir que `homologacao` passou nos critérios de aceite e que o CI está verde.
2. Abrir PR de `homologacao` para `main` com título em Conventional Commits; aguardar aprovação e merge.
3. Ajustar `version` em `package.json` se necessário e commitar via PR (nunca diretamente em `main`).
4. Validar o estado final:

```bash
npm ci
npm run typecheck
npm run test:coverage
npm run build
```

5. Criar e publicar a tag anotada:

```bash
git tag -a v0.2.0 -m "Release v0.2.0: descreve as mudanças homologadas"
git push origin v0.2.0
```

6. O workflow `.github/workflows/release.yml` confere que o commit da tag pertence ao histórico de `main` e cria a release. Para RC, use `v0.2.0-rc.1`; o workflow marca `prerelease: true`.

## 4. Histórico atual

| Versão | Commit | Situação |
|---|---|---|
| `v0.1.0` | `74ee35a` | Tag anotada publicada em 12/12/2026. Primeira tag do projeto, coerente com `package.json` (`0.1.0`). Estado validado com `npm run typecheck` e `npm run build`. Inclui o aplicativo web e a entrega P3 (modelos UML e ADR 0001). As notas de release no GitHub ficam pendentes até o workflow de release ser promovido a `main`. |

Não existiam tags ou releases antes desta. Nenhuma versão foi criada artificialmente para preencher o histórico.
