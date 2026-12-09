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
