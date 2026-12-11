# P3 — Modelo de Análise e Projeto em UML — JoyForce

## Seção 0 — Capa e versões

| Item | Valor |
|---|---|
| **Sistema** | JoyForce — acompanhamento de reabilitação de membro superior |
| **Equipe** | Equipe 1 (JoyForce) — Kleberton Miranda, Elioth Almeida, Nikolle Lima, João Augusto Rocha, Bárbara Cecim |
| **Repositório** | https://github.com/Eliothluy/joyforce |
| **Disciplina** | EC01025 — Engenharia de Software, 2026.4, Prof. Victor Ferreira, ITEC/UFPA |
| **Ferramenta de modelagem** | Mermaid (`.mmd`), renderizado com `@mermaid-js/mermaid-cli` 12.2.0 para PNG e SVG |
| **Base** | ERS v1.0 (`P2_Equipe01_ERS.docx`, 16/11/2026) e README (`fluxo único`) |
| **Emitido em** | 11/12/2026 |

**Histórico de versões**

| Versão | Data | O que mudou | Responsável |
|---|---|---|---|
| v0.1 | 07/12/2026 | Esqueleto do P3: contexto, casos de uso, SD-01/SD-02, classes, máquina de estados e proposta de arquitetura para inspeção. | Equipe JoyForce |
| v1.0 | 14/12/2026 | Versão final consolidada após a inspeção, com ADR 0001, tabelas de rastreabilidade e imagens renderizadas. | Equipe JoyForce |

> Os IDs `UC-xx`, `RF-xx`, `RNF-xx` e os limiares numéricos são idênticos aos da ERS v1.0. Diagramas de sequência são numerados `SD-01` e `SD-02`; o ADR é `0001`.

---

## Seção 1 — Modelo de contexto

![Modelo de contexto do JoyForce](modelos/contexto.png)

*[Fonte editável: `modelos/contexto.mmd` · também disponível em SVG]*

**Justificativa da fronteira (3 frases):**

1. O **Software JoyForce** fica dentro da fronteira porque é a única parte do sistema que valida, controla estado, conta repetições e guarda avaliações comparáveis, conforme o fluxo único da ERS v1.0.
2. O **Dispositivo JoyForce** fica fora da fronteira *do software* porque é hardware externo que responde à conexão e envia amostras X/Y, ainda que pertença ao próprio projeto — ele é o único sistema vizinho com troca de dados na v1.
3. SUS, prontuário hospitalar e convênios ficam fora porque a ERS v1.0 (§4.4 e §Introdução) declara explicitamente que não há integração externa nesta versão, e a clínica e o familiar/cuidador são afetados, mas não operam o sistema.

---

## Seção 2 — Casos de uso

![Casos de uso do JoyForce](modelos/casos-de-uso.png)

*[Fonte editável: `modelos/casos-de-uso.mmd` · também disponível em SVG]*

**O que mudou desde o P2 e por quê:**

- **Sem mudança semântica:** `UC-01` Cadastrar paciente, `UC-02` Preparar JoyForce, `UC-03` Realizar avaliação e `UC-04` Consultar evolução mantêm exatamente os mesmos IDs, atores, RF relacionados e fluxos alternativos da ERS v1.0.
- **Mudança apenas representacional:** o diagrama passou a desenhar as dependências de pré-condição `UC-01 → UC-02 → UC-03 → UC-04`. Motivo: tornar visível no modelo o fluxo único do README sem inventar requisito novo.
- **Não se aplica:** criar um caso de uso para "tela de login" ou "painel de evolução" não se aplica porque telas não são casos de uso — autenticação é pré-condição de `RF-01` e a evolução é saída de `UC-04`, representadas como componentes da arquitetura.

---

## Seção 3 — Diagramas de sequência

### SD-01 — Fluxo único do README

**Origem:** README, seção `Fluxo Único` · **UC-01, UC-02, UC-03 e UC-04** · **RF-01 a RF-11** · **RNF-01 a RNF-05**.

![SD-01 — fluxo único](modelos/sd-01-fluxo-unico.png)

*[Fonte editável: `modelos/sd-01-fluxo-unico.mmd` · também disponível em SVG]*

Cobre cadastro com validação e duplicidade (RF-01/RF-06), consentimento antes da avaliação (RNF-05), conexão com limite de 3,0 s (RF-02), calibração com ±50 unidades (RF-03), configuração do exercício (RF-07), contagem pela T-01 (RF-05), classificação Inicial/Acompanhamento (RF-04), registro e conclusão com falha de gravação (RF-08/RF-09) e consulta/comparação (RF-10/RF-11). O fragmento `alt` de cadastro, conexão, calibração, configuração, contagem, gravação e comparação explicita os caminhos de exceção.

### SD-02 — Preparar JoyForce: exceção, falha, prazo e cancelamento

**Origem:** **UC-02** · **RF-02 e RF-03** · complementa a máquina de estados de `Sessao`.

![SD-02 — preparação com exceções](modelos/sd-02-preparacao-excecao.png)

*[Fonte editável: `modelos/sd-02-preparacao-excecao.mmd` · também disponível em SVG]*

Detalha a resposta ao prazo de 3,0 s vencido (`Desconectada`), a decisão do fisioterapeuta entre cancelar e tentar de novo, a rejeição da calibração por variação acima de ±50 unidades e a nova tentativa que leva à calibração aceita.

---

## Seção 4 — Diagrama de classes

![Diagrama de classes do JoyForce](modelos/classes.png)

*[Fonte editável: `modelos/classes.mmd` · também disponível em SVG]*

Generalização: `Avaliacao` especializa-se em `AvaliacaoInicial` e `AvaliacaoAcompanhamento` (RF-04). Agregação: `Avaliacao` agrega `RepeticaoValida` (RF-08) e `Sessao` agrega `Amostra`. `Consentimento` é classe (e não atributo simples de `Paciente`) porque RNF-05 exige data e hora registradas antes da primeira avaliação, com regra própria de validação. **Não se aplica:** generalização entre `Exercicio` e tipos de exercício não se aplica porque a ERS v1.0 define um único exercício parametrizável, sem subtipos nomeados.

**Tabela do glossário (P2 v1.0 → modelo P3)**

| Termo do Glossário | Mapeamento: Classe, Atributo ou Fora | Justificativa |
|---|---|---|
| Amplitude | Atributo — `Avaliacao.alcanceFrente/Tras/Esquerda/Direita` | Maior deslocamento por direção registrado na sessão; não é amplitude articular clínica. |
| Amostra | Classe — `Amostra` | Conjunto de valores X/Y em um instante, enviado pelo dispositivo (RF-03/RF-05). |
| Avaliação | Classe — `Avaliacao` | Registro datado com resultados e situação; entidade do histórico. |
| Avaliação inicial | Classe — `AvaliacaoInicial` | Subclasse de `Avaliacao` usada quando o paciente tem zero avaliações anteriores (RF-04). |
| Avaliação de acompanhamento | Classe — `AvaliacaoAcompanhamento` | Subclasse de `Avaliacao` usada quando já existe ao menos uma avaliação (RF-04). |
| Calibração | Classe — `Calibracao` | Procedimento de repouso que produz a posição de referência (RF-03). |
| Dispositivo JoyForce | Classe — `DispositivoJoyForce` (sistema vizinho no contexto) | Hardware externo ao software; identificador, conexão e taxa de amostragem. |
| Evolução | Atributo derivado — `Comparacao.quantidadeAvaliacoes` e diferenças calculadas | Resultado da comparação; não é registro independente (RF-11). |
| Exercício | Classe — `Exercicio` | Atividade parametrizada por repetições-alvo, limiar e TMAX (RF-07). |
| Fisioterapeuta | Classe e ator — `Fisioterapeuta` | Usuário principal que cadastra, avalia e compara; aparece no contexto e nos SD. |
| Limiar de repetição | Atributo — `Exercicio.limiarRepeticao` | Distância mínima configurada, em unidades normalizadas (T-01). |
| Paciente | Classe e ator — `Paciente` | Pessoa em reabilitação; fornece dados e executa movimentos. |
| Posição de referência | Atributo — `Calibracao.referenciaX` e `Calibracao.referenciaY` | Offset de repouso de cada eixo usado como ponto de partida. |
| Precisão | Fora | Não há RF que meça acerto ao alvo na v1; RNF-04 mede erro de contagem, não precisão articular. |
| Repetição válida | Classe — `RepeticaoValida` | Movimento que sai da zona neutra, atinge o limiar e retorna em até TMAX (T-01). |
| Sessão | Classe — `Sessao` (atributo `situacao`) | Entidade central da máquina de estados e do fluxo único. |
| TMAX | Atributo — `Exercicio.tmax` | Tempo máximo da repetição; padrão 10,0 s inclusivo, configurável de 5,0 s a 30,0 s. |
| Unidade normalizada de posição | Fora | É uma escala (-1000 a +1000), não entidade nem atributo isolado; aparece como unidade de `Amostra.eixoX/eixoY`. |
| Zona neutra | Fora | Faixa derivada da posição de referência, aplicada na regra T-01; não é entidade persistida na v1. |
| Amplitude de movimento (ADM) | Fora | Medida clínica com goniômetro; o JoyForce mede deslocamento do dispositivo, não ângulo articular. |

---

## Seção 5 — Máquina de estados

**Entidade:** `Sessao` — a classe possui o atributo `situacao` que guarda o estado atual.

![Máquina de estados de Sessao](modelos/maquina-estados.png)

*[Fonte editável: `modelos/maquina-estados.mmd` · também disponível em SVG]*

Toda transição segue `evento [guarda] / ação`. `Concluída` e `Cancelada` são estados finais: não possuem saída porque consultar histórico e comparar avaliações não alteram a sessão (RF-10/RF-11).

**Tabela de estados**

| Estado | Significado | Alcançável por | Saídas |
|---|---|---|---|
| Criada | Sessão aberta para o paciente selecionado. | `criarSessao` | `solicitarConexao`, `cancelarSessao` |
| Em espera de conexão | Verificando resposta do dispositivo em até 3,0 s. | `solicitarConexao` (de Criada ou Desconectada) | `confirmarConexao`, `expirarConexao`, `cancelarSessao` |
| Conectada | Conexão confirmada; calibração liberada. | `confirmarConexao` | `iniciarCalibracao`, `cancelarSessao` |
| Em calibração | Coletando repouso de pelo menos 3,0 s. | `iniciarCalibracao` | `registrarReferencia`, `rejeitarCalibracao`, `cancelarSessao` |
| Calibrada | Referência aceita, sem exercício configurado. | `registrarReferencia` | `configurarExercicio`, `rejeitarParametros` (laço), `cancelarSessao` |
| Configurada | Exercício válido salvo; pronta para iniciar. | `configurarExercicio` | `iniciarAvaliacao`, `cancelarSessao` |
| Em execução | Amostras sendo interpretadas pela T-01. | `iniciarAvaliacao` | `contarRepeticao` (laço), `prazoVence` (laço), `registrarResultados`, `cancelarSessao` |
| Em andamento | Resultados registrados, avaliação ainda não concluída. | `registrarResultados [dados presentes]`, `corrigirPendencia` | `concluirAvaliacao`, `falharGravacao`, `cancelarSessao` |
| Com pendência | Dado obrigatório faltante; registro não concluído. | `registrarResultados [dados pendentes]` | `corrigirPendencia`, `cancelarSessao` |
| Falha de gravação | Erro de persistência informado ao fisioterapeuta. | `falharGravacao` | `corrigirPendencia`, `cancelarSessao` |
| Desconectada | Falha de conexão: resposta após 3,0 s ou ausente. | `expirarConexao` | `solicitarConexao`, `cancelarSessao` |
| Calibração rejeitada | Variação acima de ±50 unidades em qualquer eixo. | `rejeitarCalibracao` | `iniciarCalibracao`, `cancelarSessao` |
| Concluída | Avaliação gravada como Inicial ou Acompanhamento. | `concluirAvaliacao` | Estado final (justificado acima) |
| Cancelada | Sessão encerrada sem avaliação concluída. | `cancelarSessao` | Estado final (justificado acima) |

**Tabela de eventos**

| Evento | Origem | Onde aparece | Transição principal |
|---|---|---|---|
| `criarSessao` | pessoa (fisioterapeuta) | SD-01: `InterfaceWeb → ServicoJoyForce: criarSessao(codigo)` | `[*] → Criada` |
| `solicitarConexao` | pessoa | SD-01 e SD-02: `Fisio → InterfaceWeb` | `Criada/Desconectada → Em espera de conexão` |
| `confirmarConexao` | sistema vizinho (resposta do `DispositivoJoyForce`) | SD-01 e SD-02: `InterfaceWeb → ServicoJoyForce` | `Em espera → Conectada` |
| `expirarConexao` | relógio (prazo de 3,0 s) | SD-01 e SD-02: `InterfaceWeb → ServicoJoyForce` | `Em espera → Desconectada` |
| `iniciarCalibracao` | pessoa | SD-01 e SD-02: `Fisio → InterfaceWeb` | `Conectada/Calibração rejeitada → Em calibração` |
| `registrarReferencia` | sistema vizinho (amostras) + relógio (≥ 3,0 s) | SD-01 e SD-02: `ServicoJoyForce → MotorMovimento` | `Em calibração → Calibrada` |
| `rejeitarCalibracao` | sistema vizinho (amostras com variação > ±50) | SD-01 e SD-02: `ServicoJoyForce → ServicoJoyForce` | `Em calibração → Calibração rejeitada` |
| `configurarExercicio` | pessoa | SD-01: `Fisio → InterfaceWeb` | `Calibrada → Configurada` |
| `rejeitarParametros` | pessoa (valor fora da faixa) | SD-01: `ServicoJoyForce → ServicoJoyForce` | `Calibrada → Calibrada` (laço, configuração anterior preservada) |
| `iniciarAvaliacao` | pessoa | SD-01: `Fisio → InterfaceWeb` | `Configurada → Em execução` |
| `contarRepeticao` | sistema vizinho (amostra válida segundo T-01) | SD-01: `MotorMovimento → ServicoJoyForce` | `Em execução → Em execução` |
| `prazoVence` | relógio (tempo > TMAX) | SD-01: `MotorMovimento → ServicoJoyForce` | `Em execução → Em execução` (movimento descartado) |
| `registrarResultados` | pessoa (encerramento do exercício) | SD-01: `InterfaceWeb → ServicoJoyForce` | `Em execução → Em andamento` ou `→ Com pendência` |
| `corrigirPendencia` | pessoa | SD-01: `Fisio → InterfaceWeb` | `Com pendência/Falha de gravação → Em andamento` |
| `falharGravacao` | pessoa (comando de encerramento; erro retornado pelo repositório interno) | SD-01: `ServicoJoyForce → ServicoJoyForce` | `Em andamento → Falha de gravação` |
| `concluirAvaliacao` | pessoa | SD-01: `ServicoJoyForce → ServicoJoyForce` | `Em andamento → Concluída` |
| `cancelarSessao` | pessoa | SD-01 e SD-02: `InterfaceWeb → ServicoJoyForce` | qualquer estado ativo → `Cancelada` |

---

## Seção 6 — Arquitetura

![Arquitetura de blocos](modelos/arquitetura-blocos.png)

*[Fonte editável: `modelos/arquitetura-blocos.mmd` · também disponível em SVG]*

**Legenda:** caixa verde = componente interno do software; caixa azul = ator ou sistema vizinho; caixa amarela = banco de dados do próprio sistema (dentro da fronteira, atrás do `RepositorioJoyForce`); seta = quem fala com quem, com o dado trocado no rótulo.

**Padrões adotados e onde entram:**

- **Arquitetura em camadas** — `InterfaceWeb` (apresentação), `ServicoJoyForce` (aplicação), `Sessao`/`Exercicio`/`RepeticaoValida`/`Avaliacao` (domínio) e `RepositorioJoyForce`/`Autenticação` (infraestrutura). Justificada por `RF-01` (fisioterapeuta identificado), `RF-04`, `RF-08`, `RF-09` e por `RNF-05`.
- **Porta e adaptador para o dispositivo** — `DispositivoJoyForce` é sistema vizinho; o `MotorMovimento` o acessa por adaptador, isolando o transporte (evolução da HU-02/RF-02). Justificada por `RF-02`, `RF-03`, `RNF-02` e `RNF-03`.
- **Processamento de tempo real no cliente** — `MotorMovimento` aplica T-01 e calcula estabilidade antes de enviar contagens; endereça `RNF-01` (p95 ≤ 100 ms), `RNF-04` (erro ≤ 1 em 20) e o limiar de ±50 de `RF-03`.
- **Separação comando/consulta** — comandos alteram `Sessao` e gravam `Avaliacao`; `consultarHistorico` e `compararAvaliacoes` não alteram registros (`RF-10`, `RF-11`).

**Não se aplica:** saga distribuída e CQRS com banco de leitura separado não se aplicam porque o fluxo é uma transação local em um único serviço, sem participantes de outros donos e sem volume que justifique réplica.

![Visão física](modelos/arquitetura-fisica.png)

*[Fonte editável: `modelos/arquitetura-fisica.mmd` · também disponível em SVG]*

**Visão física:** o dispositivo e o `MotorMovimento`/`InterfaceWeb` rodam no computador da clínica (comunicação serial/USB e eventos locais); o `Serviço JoyForce` e a `Autenticação` rodam no servidor de aplicação (Vercel) via HTTPS/JSON; o `Repositório JoyForce` acessa o PostgreSQL gerenciado por pool TCP/Pg. O banco é nó de infraestrutura do próprio sistema — não é sistema vizinho.

---

## Seção 7 — ADR 0001

# ADR 0001 — Arquitetura do JoyForce: camadas com tempo real no cliente

- **Data:** 07/12/2026 (v0.1); revisado em 09/12/2026.
- **Status:** Aceita (proposta para o P3 v1.0 de 14/12/2026).
- **Decisores:** Equipe 1 (JoyForce).

## Contexto

O JoyForce deve sustentar, com um protótipo acadêmico e hardware real, o fluxo único: cadastrar paciente → conectar e calibrar → avaliação inicial → registrar resultados → repetir sessões → comparar evolução. As métricas que condicionam a arquitetura são, com os IDs e limiares exatos da ERS v1.0: **RNF-01** — p95 ≤ 100 ms entre recebimento da amostra e atualização visual; **RNF-02** — 50 Hz ± 5 Hz em janelas contínuas de 60 s; **RNF-03** — perda ≤ 2% das amostras esperadas em sessão contínua de 10 min; **RNF-04** — erro de no máximo 1 repetição em cada sequência padronizada de 20 movimentos; **RNF-05** — 100% dos pacientes com consentimento registrado (data e hora) antes da primeira avaliação.

Restrições: o dispositivo é deslizado sobre a mesa durante exercícios de membro superior; os limites são inclusivos (resposta em até 3,0 s, variação de até ±50 unidades normalizadas, TMAX padrão de 10,0 s configurável de 5,0 s a 30,0 s); não há integração com SUS, prontuário ou convênios na v1 (ERS §4.4); não há certificação médica, diagnóstico automático nem prescrição; a equipe é formada por cinco integrantes e a entrega final do P3 está prevista para 14/12/2026.

## Decisão

Adotar quatro decisões complementares:

1. **Arquitetura em camadas.** Apresentação (`InterfaceWeb`) → Aplicação (`ServicoJoyForce`) → Domínio (`Sessao`, `Calibracao`, `Exercicio`, `RepeticaoValida`, `Avaliacao`) → Infraestrutura (`RepositorioJoyForce`, `Autenticação`). Cada comando de caso de uso entra pela apresentação e é orquestrado pelo serviço; as regras de estado ficam no domínio (`Sessao.situacao`).
2. **Processamento de tempo real no cliente.** O `MotorMovimento` roda no navegador, mantém um buffer local de amostras, aplica a T-01 (RF-05) e calcula a estabilidade da calibração (RF-03) antes de enviar contagens e referências ao serviço. Atualização visual e captura não atravessam a rede.
3. **Porta e adaptador para o dispositivo.** `DispositivoJoyForce` é sistema vizinho (hardware externo ao software) e é acessado por um adaptador de comunicação atrás do `MotorMovimento`; o transporte pode mudar sem alterar UC-02 ou os RF (evolução registrada na HU-02 da ERS).
4. **Separação comando/consulta.** Comandos alteram o estado de `Sessao` e gravam `Avaliacao`; consultas (`consultarHistorico`, `compararAvaliacoes`) apenas leem e não modificam registros. O banco de dados do próprio sistema fica **dentro** da fronteira, atrás de `RepositorioJoyForce`.

Padrões que **não se aplicam**: saga distribuída não se aplica porque o fluxo é uma transação local em um único serviço, sem participantes de outros donos; CQRS com banco de leitura separado não se aplica porque o volume de avaliações do protótipo não justifica réplica.

## Alternativa rejeitada

**Processar cada amostra no servidor.** O navegador enviaria todas as amostras por WebSocket ao `ServicoJoyForce`, que executaria a T-01 e devolveria a contagem para a tela. É uma alternativa real e defensável: centraliza a regra em um único ponto, simplifica o cliente e facilita auditoria e validação clínica posterior.

Rejeição: o RTT e o jitter da rede entre clínica e servidor estourariam o limite de p95 ≤ 100 ms (RNF-01) no caminho amostra → atualização visual; a taxa de 50 Hz ± 5 Hz (RNF-02) passaria a depender de uplink contínuo; e perdas de pacote agravariam o limite de 2% em 10 min (RNF-03). Como o dispositivo já está fisicamente conectado ao computador da clínica, o salto extra de rede acrescentaria latência sem ganho funcional.

## Consequências

**Ganhos concretos:** atualização visual no mesmo loop da captura (RNF-01); taxa e perda controladas no cliente (RNF-02, RNF-03); T-01 testável isoladamente contra as 8 combinações e os 10 sequências de 20 movimentos (RNF-04); consentimento verificado pelo serviço antes de `concluirAvaliacao` (RNF-05); troca de transporte do dispositivo sem mudança de casos de uso.

**Perdas e trade-offs explícitos:**

- A T-01 e os limiares passam a existir em dois lugares — `MotorMovimento` (tempo real) e `ServicoJoyForce` (revalidação na gravação). Há risco real de divergência entre cliente e servidor; a mitigação é manter uma única tabela T-01 e constantes de domínio compartilhadas, mas o custo de sincronização permanece.
- Relógios diferentes: os 3,0 s de conexão/calibração e o TMAX são medidos no cliente; a auditoria no servidor depende de carimbos de tempo enviados depois. Pode existir divergência da ordem do RTT.
- O buffer local é volátil: se a aba for fechada, amostras ainda não enviadas são perdidas. O RNF-03 é atendido em sessão contínua de 10 min, não em interrupções.
- A separação cliente/servidor adiciona lotes, ordenação de mensagens e testes de integração — mais complexidade para uma equipe de cinco pessoas.

## Cenário de ataque e resposta

**Origem do cenário (declarada):** o cenário de ataque da Aula 14 da equipe vizinha não consta no repositório. Por decisão explícita da equipe, adota-se como **substituto declarado** a inspeção cruzada recebida da **Equipe 5 – System Lab** (Walex Abnassif, Paulo Victor Guerreiro, Luís Otavio Lopes e Moyses Damasceno), de 04/11/2026, sobre a ERS v0.1. Trata-se de um proxy: não é o cenário da Aula 14 e a ressalva está registrada em `LIMITACOES.md`.

**Ataque recebido (10 apontamentos):** ausência da tabela de decisão T-01; RF-04 cobrindo apenas zero avaliações e apenas o sucesso; limites "até 3 segundos" e "3 segundos" sem declarar inclusão; RF-01 sem formato de data/telefone e sem regra de duplicidade; "50 unidades" sem grandeza física; termos "limiar do movimento" e "posição de referência" ausentes do glossário; critérios de aceitação inverificáveis; texto-guia do Passo 3 sem RF correspondente.

**Resposta arquitetural da Equipe 1:**

| Apontamento atacado | Resposta na arquitetura e nos modelos |
|---|---|
| Sem T-01 | T-01 implementada no `MotorMovimento` com as 8 combinações e TMAX inclusivo; `Exercicio` guarda `limiarRepeticao` e `tmax` (RNF-04). |
| RF-04 parcial | `ServicoJoyForce.classificarAvaliacao(quantidade)` mais as subclasses `AvaliacaoInicial` e `AvaliacaoAcompanhamento`; estados `Com pendência`, `Falha de gravação` e `Cancelada` cobrem recusa e erro. |
| Limites sem fronteira | Constantes de domínio com 3,0 s inclusivo, variação ≤ ±50 unidades normalizadas e TMAX de 10,0 s inclusivo, usadas por `Sessao` e pelo serviço. |
| Cadastro duplicado | `RepositorioJoyForce.verificarDuplicidade(nome, nascimento)` e confirmação explícita na `InterfaceWeb`; sem confirmação, `Sessao` vai para `Cancelada`. |
| Unidade ambígua | Glossário v1.0 define "unidade normalizada de posição" (-1000 a +1000); `Amostra.eixoX/eixoY` e `Calibracao.referenciaX/Y` usam essa unidade. |
| Termos fora do glossário | Seção 4 do documento P3 mapeia "Limiar de repetição" → `Exercicio.limiarRepeticao` e "Posição de referência" → `Calibracao.referenciaX/Y`. |
| Critérios inverificáveis | HU-01/CA1–CA3 com valores concretos (telefone de 10 e 9 dígitos), preservados da ERS v1.0 e ligados aos RF na matriz. |
| Passo 3 sem RF | Tabela de ligação da Seção 8 relaciona cada UC de prioridade M a SD, classes, estados e componentes; a correspondência histórica do Passo 3 permanece como pergunta aberta P-03, sem invenção. |

*[Arquivo integral: `adr/0001-arquitetura.md`]*

---

## Seção 8 — Ligação entre modelos

Prioridade **M** segundo a matriz de rastreabilidade da ERS v1.0: `UC-01` (RF-01, RF-06), `UC-02` (RF-02, RF-03), `UC-03` (RF-03, RF-04, RF-05, RF-08, RF-09) e `UC-04` (RF-11) — portanto, os quatro casos de uso são contemplados.

| UC (ID e Nome) | Diagrama de Sequência | Classes Envolvidas | Estado(s) que Muda(m) | Componente(s) da Arquitetura |
|---|---|---|---|---|
| **UC-01 — Cadastrar paciente** (RF-01, RF-06; RNF-05) | SD-01 (cadastro, duplicidade, consentimento) | `Fisioterapeuta`, `Paciente`, `Consentimento`, `InterfaceWeb`, `ServicoJoyForce`, `RepositorioJoyForce` | `Criada` → `Cancelada` quando a duplicidade não é confirmada; consentimento registrado antes de `iniciarAvaliacao` | `Interface Web`, `Autenticação`, `Serviço JoyForce`, `Repositório JoyForce` |
| **UC-02 — Preparar JoyForce** (RF-02, RF-03) | SD-01 e SD-02 (conexão, prazo, calibração e nova tentativa) | `Sessao`, `DispositivoJoyForce`, `Calibracao`, `MotorMovimento`, `ServicoJoyForce`, `RepositorioJoyForce` | `Criada` → `Em espera de conexão` → `Conectada` → `Em calibração` → `Calibrada` ou `Desconectada`/`Calibração rejeitada` → `Cancelada` | `Interface Web`, `Motor de Movimento`, `Serviço JoyForce`, `Repositório JoyForce`, `Dispositivo JoyForce` (vizinho) |
| **UC-03 — Realizar avaliação** (RF-04, RF-05, RF-07, RF-08, RF-09; RNF-01 a RNF-04) | SD-01 (configuração, T-01, resultados e conclusão) | `Exercicio`, `Amostra`, `RepeticaoValida`, `Avaliacao`, `AvaliacaoInicial`, `AvaliacaoAcompanhamento`, `MotorMovimento`, `ServicoJoyForce`, `RepositorioJoyForce` | `Configurada` → `Em execução` → `Em andamento` → `Concluída`, com desvios para `Com pendência` e `Falha de gravação` | `Interface Web`, `Motor de Movimento`, `Serviço JoyForce`, `Repositório JoyForce` |
| **UC-04 — Consultar evolução** (RF-10, RF-11) | SD-01 (histórico e comparação) | `Paciente`, `Avaliacao`, `Comparacao`, `InterfaceWeb`, `ServicoJoyForce`, `RepositorioJoyForce` | Nenhuma: são consultas; `Concluída` permanece inalterada. | `Interface Web`, `Serviço JoyForce`, `Repositório JoyForce` |

---

## Seção 9 — IA e limitações

**Declaração de uso de IA:** os modelos, o ADR 0001, as tabelas de rastreabilidade e a consolidação deste documento foram elaborados com apoio de IA (**Hy4 flash Free**, via OpenCode) em 11/12/2026, a partir da ERS v1.0, do README e de `docs/MODELAGEM-UML.md`. A IA foi usada para organizar o encadeamento requisitos → casos de uso → participantes → contexto → sequência → classes → estados → arquitetura, gerar as fontes Mermaid e conferir a consistência nominal. A equipe revisou todos os IDs, limiares, nomes do glossário e a redação final. O registro completo e incremental está em `IA.md`.

**Limitações e ressalvas:**

1. **Cenário de ataque:** o da Aula 14 (equipe vizinha) não está no repositório; o ADR 0001 usa, por decisão da equipe, a inspeção da Equipe 5 – System Lab (04/11/2026) como substituto **declarado**. Não é o cenário original.
2. **Perguntas em aberto da ERS:** P-01 (transporte sem fio obrigatório?), P-02 (quais métricas são indicadores clínicos validados?) e P-03 (qual RF corresponde ao Passo 3 da Aula 10?) seguem sem resposta; nenhuma foi respondida por conta própria.
3. **Divergências README × ERS (sinalizadas, não alteradas):** o README nomeia o paciente como usuário principal e descreve o hardware vestido no braço, enquanto a ERS nomeia o fisioterapeuta como usuário principal e descreve o dispositivo deslizado sobre a mesa. Os modelos seguem a ERS para requisitos e limiares, conforme a convenção do repositório.
4. **Renderização:** as imagens foram geradas com `@mermaid-js/mermaid-cli` instalado via `npx` fora do repositório; as fontes `.mmd` estão versionadas, mas o renderizador não é dependência declarada do projeto.
5. **Validação:** não há validação clínica, certificação médica nem implementação de LGPD completa — apenas o consentimento de `RNF-05` foi modelado, como boa prática de protótipo.
6. **Data da versão final:** a capa registra v1.0 em 14/12/2026 conforme o plano de entrega, data posterior à emissão deste rascunho (11/12/2026).
