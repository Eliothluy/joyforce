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

- Versão oficial atual: `v0.1.0` (`package.json` `0.1.0`).
- Branches permanentes: `main` (produção), `staging` (integração), `homologacao` (aceite).
- Como contribuir e padrão de commits: [`docs/CONTRIBUTING.md`](./docs/CONTRIBUTING.md)
- Versionamento e releases: [`docs/RELEASING.md`](./docs/RELEASING.md)
- Auditoria, ações aplicadas e configurações remotas pendentes: [`docs/GOVERNANCA.md`](./docs/GOVERNANCA.md)

## Modelagem UML (P3)

- Documento consolidado: [`docs/P3_Equipe01_Modelos.md`](./docs/P3_Equipe01_Modelos.md)
- Diagramas (fontes `.mmd` e imagens `.png`/`.svg`): [`docs/modelos/`](./docs/modelos/)
- Decisão arquitetural ADR 0001: [`docs/adr/0001-arquitetura.md`](./docs/adr/0001-arquitetura.md)

## Limitações

Ver [`LIMITACOES.md`](./LIMITACOES.md).

## Uso de IA

Ver [`IA.md`](./IA.md).
