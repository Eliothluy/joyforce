# JoyForce

JoyForce é um sistema web para acompanhar a fisioterapia de pessoas com dificuldade motora no braço. A proposta é registrar os movimentos feitos com o dispositivo JoyForce durante uma sessão, contar as repetições válidas e guardar as avaliações do paciente para que o fisioterapeuta acompanhe a evolução entre uma sessão e outra.

O problema é conhecido de quem passa por reabilitação: os exercícios são repetitivos, o progresso é difícil de perceber no dia a dia e essa falta de retorno costuma derrubar a aderência. O JoyForce reúne informações da sessão — amplitude dos movimentos, repetições e constância semanal — em uma ficha que pode ser consultada depois. Não é um diagnóstico nem uma prescrição: a decisão clínica continua com o fisioterapeuta.

O projeto é desenvolvido na disciplina EC01025 — Engenharia de Software (2026.4, ITEC/UFPA), pela Equipe 1 (JoyForce): Kleberton Miranda, Elioth Almeida, Nikolle Lima, João Augusto Rocha e Bárbara Cecim, com o Prof. Victor Ferreira. O código está em https://github.com/Eliothluy/joyforce.

## Quem usa

- **Fisioterapeuta:** cadastra pacientes, prepara e acompanha as sessões e lê os resultados na ficha de cada paciente. É quem opera o sistema no dia a dia.
- **Paciente:** executa os movimentos propostos. O resultado da sessão entra no histórico usado nas comparações seguintes.
- **Clínica ou centro de reabilitação:** tem interesse no acompanhamento, mas não participa do fluxo diário. Nesta versão não há um painel gerencial completo.

## Como funciona uma sessão

1. **Cadastro.** O fisioterapeuta informa nome, data de nascimento, lesão ou diagnóstico e telefone com 10 dígitos. O formulário valida os campos antes de gravar.
2. **Conexão e calibração.** O dispositivo precisa confirmar a conexão em até 3 s. Depois, o paciente fica em repouso por 3 s; a referência é aceita quando a variação do sinal é de até 50 unidades. Se o prazo vencer ou a variação passar do limite, a sessão não avança e é feita uma nova tentativa.
3. **Execução.** O exercício padrão usa uma zona neutra de -30 a 30, limiar de 120 unidades e tempo máximo de 10 s por movimento. Uma repetição conta quando o sinal sai da zona neutra, atinge o limiar e volta em até 10 s. O contador e o gráfico do sinal são atualizados no navegador enquanto o paciente se move.
4. **Resultado.** A sessão guarda o total de repetições válidas e a maior amplitude observada. A primeira sessão concluída gera a avaliação **inicial**; as seguintes geram avaliações de **acompanhamento**. A tela de resultado compara o desempenho com a sessão anterior e com a avaliação inicial.
5. **Evolução.** A ficha do paciente reúne avaliações, gráfico de evolução, alcances por direção, histórico de sessões e semanas de constância. O painel inicial mostra um resumo dos últimos 7 dias, sessões que podem ser retomadas e o feed de atividades.

## O que está implementado

Além do fluxo acima, o repositório já traz:

- Login por e-mail e senha com cookie `httpOnly` válido por 8 h. O token fica no navegador; no banco é guardado apenas o hash. Cada fisioterapeuta vê somente os pacientes que cadastrou — acesso de outro usuário retorna 404, sem revelar que o registro existe.
- Lista de pacientes com busca por nome e ficha individual com gráficos e opção de impressão.
- Uma camada de dispositivo com duas fontes atrás da mesma interface: um gerador de demonstração, que funciona sem hardware, e o aparelho real, lido pelo cabo USB (Web Serial) com o protocolo do firmware 1.2.0. A escolha é feita na tela de preparação e vale para a conexão, a calibração e o exercício.
- Envio das repetições em lotes com número de sequência. Se a rede falhar, o lote é reenviado sem duplicar registros, e uma sessão interrompida pode ser retomada de onde estava.
- Seed com duas contas de demonstração e pacientes com sessões distribuídas em datas relativas ao dia atual, incluindo casos de estado vazio, platô e sessão abortada.
- O jogo de formar figuras, um modo da sessão em `/sessao/[id]/figuras`: o paciente inclina o JoyForce para contornar círculo, quadrado, triângulo, estrela e coração. Cada figura completa é gravada (`FiguraConcluida`) com tempo e precisão e aparece no resultado da sessão; sem o aparelho, o cursor segue o mouse.
- 129 testes com Vitest sobre as regras de domínio, a regra de calibração do servidor, o jogo de figuras, a leitura do protocolo do firmware e a camada de dispositivo. O adaptador do aparelho real é testado contra uma porta que imita a placa. A CI valida commits, executa os testes, o typecheck e o build.

## Tecnologias

O JoyForce é um monólito Next.js 15 (App Router) em TypeScript, com React 19 e Tailwind CSS 4. A API é feita com Route Handlers, os dados de entrada são validados com Zod e as senhas são hasheadas com bcryptjs. O banco é Postgres 16 acessado por Prisma 6: Docker Compose para uso local e Neon como opção em produção. Os testes usam Vitest.

A captura e a interpretação do sinal acontecem no navegador — é lá que rodam a calibração e a máquina de estados que conta as repetições. O servidor cuida de autenticação, validação, transições da sessão e persistência. Essa decisão arquitetural está registrada no [ADR 0001](./docs/adr/0001-arquitetura.md).

## Rodando localmente

Requisitos: Node 22.12 ou superior (a CI usa Node 24), npm e Docker com Compose para subir o Postgres.

```bash
npm install
cp .env.example .env
docker compose up -d db
npm run db:push
npm run db:seed
npm run dev
```

O `db:seed` apaga os dados atuais do banco antes de recriar a base de demonstração. Depois de rodá-lo, entre com `ana.ribeiro@joyforce.app` ou `bruno.souza@joyforce.app`; a senha das duas contas é `joyforce123`. As contas têm pacientes diferentes, o que permite conferir o isolamento entre elas.

Para usar o aparelho real, grave o firmware de `hardware/firmware/joyforce_fw/` no ESP32, conecte-o pelo cabo USB e abra o site no Chrome ou no Edge do computador. Na preparação da sessão, clique em “Usar dispositivo real”: o navegador pede para escolher a porta, o site confirma a conexão e calibra com o aparelho em repouso. Abrir a porta reinicia a placa, então o site a mantém aberta da preparação até o fim do exercício.

Se não quiser usar Docker, aponte `DATABASE_URL` no `.env` para um Postgres acessível. O cliente Prisma também aceita as variáveis geradas por integrações de Vercel e Supabase; o passo a passo para produção está em [`docs/DEPLOY-VERCEL.md`](./docs/DEPLOY-VERCEL.md).

Antes de abrir uma PR, estes comandos reproduzem o que a CI executa:

```bash
npm run typecheck
npm test
npm run test:coverage
npm run build
```

## Documentação

- **Requisitos:** a ERS v1.0 em [`docs/P2_Equipe01_ERS.docx`](./docs/P2_Equipe01_ERS.docx) é a referência de requisitos; o esqueleto v0.1 em [`docs/P2_JoyForce_ESQUELETO_HOJE_04-11_com_URL_261104_124621.pdf`](./docs/P2_JoyForce_ESQUELETO_HOJE_04-11_com_URL_261104_124621.pdf) registra a entrega de 04/11.
- **Contrato e deploy:** [`docs/CONTRATO-API.md`](./docs/CONTRATO-API.md) descreve endpoints, regras da API e a camada de dispositivo; [`docs/DEPLOY-VERCEL.md`](./docs/DEPLOY-VERCEL.md) cobre banco e publicação.
- **Circuito e firmware:** [`hardware/`](./hardware) reúne o firmware do ESP32 com o MPU-6050, as ferramentas de bancada e a foto do circuito, separados do código do site.
- **Modelagem:** [`docs/P3_Equipe01_Modelos.md`](./docs/P3_Equipe01_Modelos.md) consolida os modelos UML da P3, com fontes e imagens em [`docs/modelos/`](./docs/modelos/). O documento anterior está em [`docs/MODELAGEM-UML.md`](./docs/MODELAGEM-UML.md) e a decisão de arquitetura, em [`docs/adr/0001-arquitetura.md`](./docs/adr/0001-arquitetura.md).
- **Processo:** [`docs/CONTRIBUTING.md`](./docs/CONTRIBUTING.md) define branches, commits e fluxo de PR; [`docs/RELEASING.md`](./docs/RELEASING.md) define versionamento; [`docs/GOVERNANCA.md`](./docs/GOVERNANCA.md) registra a configuração do repositório.
- **Registros:** [`LIMITACOES.md`](./LIMITACOES.md) reúne as ressalvas do projeto e [`IA.md`](./IA.md) registra, com data e motivo, cada contribuição feita com apoio de IA.

## Escopo e limitações

Ficam fora desta versão: validação clínica e certificação médica, diagnóstico ou prescrição automáticos, exercícios de outras partes do corpo, gamificação com ranking ou multiplayer, IA preditiva, integração com prontuário, SUS, convênios ou faturamento, aplicativo móvel nativo com offline, painel gerencial completo e LGPD para produção. Os valores de amplitude são unidades de deslocamento do dispositivo, não medida articular clínica.

O aparelho real é lido por Web Serial, que só existe no Chrome e no Edge, no computador. O site fala com o circuito pelo protocolo do firmware 1.2.0 e foi conferido contra uma porta que imita a placa e pelo fluxo completo no navegador com essa porta no lugar do aparelho; a bancada com o ESP32 de verdade ainda não foi feita. O gerador de demonstração continua sendo o padrão, para que o fluxo possa ser testado sem hardware, o que também se afasta da ideia original de usar somente dados reais.

Algumas decisões seguem em aberto e não foram tomadas por conta própria. O canvas original descreve o hardware vestido no braço e o paciente como usuário principal, enquanto a ERS v1.0 descreve o dispositivo deslizado sobre a mesa e o fisioterapeuta como usuário principal; os modelos P3 seguem a ERS. Também não há resposta para as perguntas P-01 a P-03 da ERS, incluindo qual requisito corresponde ao Passo 3 da oficina. O cenário de ataque da Aula 14 foi substituído de forma declarada pela inspeção recebida da Equipe 5. Há ainda três pontos em que o circuito e o site não batem com a ERS v1.0, registrados em [`LIMITACOES.md`](./LIMITACOES.md): o circuito mede a inclinação do aparelho, enquanto a ERS descreve o dispositivo deslizando sobre a mesa; o limiar padrão do exercício no site é 120 unidades, e na ERS é 300; e a calibração do site avalia só o eixo do exercício, enquanto a ERS pede os dois eixos.

Na parte de infraestrutura, o renderizador das imagens Mermaid não é dependência do projeto e o schema é aplicado com `db push` em vez de migrations versionadas. A release `v0.1.0` tem a tag publicada, mas ainda sem notas no GitHub, e há dívida técnica em dependências de produção (Zod 3). Os detalhes estão em [`LIMITACOES.md`](./LIMITACOES.md) e [`docs/GOVERNANCA.md`](./docs/GOVERNANCA.md).

## Versão e uso de IA

A versão atual é `0.1.0`, com a tag anotada `v0.1.0` publicada. As branches permanentes são `main`, `staging` e `homologacao`, e o fluxo de trabalho vai de `feature/*`, `fix/*` ou `docs/*` para `staging`, depois `homologacao` e, por fim, `main`. O histórico de uso de inteligência artificial do semestre fica em [`IA.md`](./IA.md), atualizado por acréscimo a cada contribuição com IA.
