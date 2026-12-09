# Modelagem UML e Comportamental — JoyForce

Documentação de apoio baseada na **ERS v1.0 (16/11/2026)** em [`P2_Equipe01_ERS.docx`](./P2_Equipe01_ERS.docx), organizando o encadeamento completo da especificação até os fluxos alternativos (`alt`):

> **Requisitos do JoyForce** → **Casos de Uso** → **Definir Participantes** → **Diagrama de Contexto** → **Diagramas de Sequência** → **Caminhos Alternativos (`alt`)**

---

## 1. Requisitos do JoyForce (Base da Modelagem)

- **Fluxo único:** Cadastrar/localizar paciente (`RF-01`, `RF-06`) → Confirmar conexão e calibrar dispositivo (`RF-02`, `RF-03`) → Configurar exercício (`RF-07`) → Contar movimentos válidos pela tabela `T-01` (`RF-05`) → Registrar e concluir avaliação (`RF-04`, `RF-08`, `RF-09`) → Consultar histórico e comparar evolução (`RF-10`, `RF-11`).
- **Principais limiares e regras da ERS v1.0:**
  - **`RF-01` (Cadastro):** nome completo, data de nascimento (`DD/MM/AAAA`, não futura), lesão/diagnóstico, telefone (`10` ou `11` dígitos). Mesmo nome + mesma data dispara alerta de possível duplicidade exigindo confirmação explícita.
  - **`RF-02` (Conexão):** resposta do dispositivo em `≤ 3,0 s` (inclusivo) exibe `"Conectado"`; acima disso ou sem resposta exibe `"Desconectado"` e bloqueia o início da sessão.
  - **`RF-03` (Calibração):** repouso por `≥ 3,0 s` (inclusivo) com leituras X e Y na escala normalizada de `-1000` a `+1000`; variação dentro de `±50` unidades normalizadas em cada eixo aceita a referência; acima disso rejeita e pede nova tentativa.
  - **`RF-04` (Classificação da avaliação):** `0` avaliações anteriores → **Inicial** (linha de base); `≥ 1` avaliação anterior → **Acompanhamento**.
  - **`RF-05` + `T-01` (Contagem):** conta 1 repetição somente quando o movimento **sai da zona neutra**, **atinge o limiar** e **retorna à zona neutra em até `TMAX`** (padrão `10,0 s` inclusivo; configurável de `5,0 s` a `30,0 s`).
  - **`RF-06` (Localização):** busca por nome completo, parte do nome (`≥ 3` caracteres) ou código do paciente.
  - **`RF-07` (Configuração do exercício):** repetições-alvo `1` a `50`; limiar entre `150` e `900` unidades normalizadas (padrão `300`); `TMAX` entre `5,0 s` e `30,0 s` (padrão `10,0 s`).
  - **`RF-08` e `RF-09` (Resultados e conclusão):** vincula repetições válidas, alcances (frente, trás, esquerda, direita), duração e exercício; grava com `"Avaliação salva"` ou mantém em andamento se houver pendência.
  - **`RF-10` e `RF-11` (Histórico e comparação):** histórico em ordem cronológica decrescente; comparação de `2` a `5` avaliações concluídas do **mesmo paciente**.
  - **Requisitos não funcionais críticos:** `RNF-01` (`p95 ≤ 100 ms` até atualização visual), `RNF-02` (`50 Hz ± 5 Hz` em janelas de `60 s`), `RNF-03` (perda `≤ 2%` em `10 min`), `RNF-04` (erro `≤ 1` em `20` movimentos), `RNF-05` (consentimento LGPD registrado antes da primeira avaliação).

---

## 2. Casos de Uso (`UC-01` a `UC-04`)

| Caso de Uso | Ator Principal | Outros Atores | Requisitos | Principais fluxos alternativos (`alt`) |
|---|---|---|---|---|
| **UC-01 — Cadastrar paciente** | Fisioterapeuta | Paciente *(fonte dos dados)* | `RF-01`, `RF-06` | Campo ausente/inválido; possível duplicidade (confirmar ou cancelar) |
| **UC-02 — Preparar JoyForce** | Fisioterapeuta | Dispositivo JoyForce | `RF-02`, `RF-03` | Sem resposta / `> 3,0 s`; variação `> ±50` unid. na calibração |
| **UC-03 — Realizar avaliação** | Fisioterapeuta | Paciente, Dispositivo JoyForce | `RF-04`, `RF-05`, `RF-07`, `RF-08`, `RF-09` | Parâmetro inválido; movimento fora de `T-01`; Inicial vs. Acompanhamento; falha/pendência ao salvar |
| **UC-04 — Consultar evolução** | Fisioterapeuta | Paciente *(autorizado)* | `RF-10`, `RF-11` | Sem avaliações; `< 2` selecionadas; avaliações de pacientes diferentes |

### Visão geral de atores e casos de uso

```mermaid
flowchart LR
    FISIO["Fisioterapeuta (Ator Principal)"]
    PAC["Paciente (Ator Direto)"]
    HW["Dispositivo JoyForce"]

    subgraph SISTEMA["Fronteira do Software JoyForce"]
        UC01(["UC-01: Cadastrar paciente"])
        UC02(["UC-02: Preparar JoyForce"])
        UC03(["UC-03: Realizar avaliacao"])
        UC04(["UC-04: Consultar evolucao"])
    end

    FISIO --> UC01
    FISIO --> UC02
    FISIO --> UC03
    FISIO --> UC04

    PAC -.->|"Fornece dados"| UC01
    PAC -->|"Executa movimentos"| UC03
    PAC -->|"Consulta historico"| UC04

    HW -->|"Confirma conexao e calibra"| UC02
    HW -->|"Envia amostras 50 Hz"| UC03
```

---

## 3. Definir Participantes

### Participantes externos (fora da fronteira do software)
1. **Fisioterapeuta** *(usuário principal)* — cadastra e localiza pacientes, solicita conexão e calibração, configura exercícios, encerra avaliações e compara resultados.
2. **Paciente** *(usuário direto)* — fornece dados cadastrais, executa os movimentos físicos com o dispositivo e acompanha seu feedback e evolução.
3. **Dispositivo JoyForce** *(hardware externo)* — responde à verificação de conexão e transmite amostras contínuas de posição nos eixos X e Y (`50 Hz`).

### Participantes internos (componentes do software nos diagramas de sequência)
4. **Interface Web (UI)** — telas de cadastro, preparação, execução (kiosk), resultado e histórico.
5. **Motor de Movimento (`T-01`)** — calcula estabilidade na calibração (`RF-03`) e executa a máquina de estados das repetições (`RF-05`) em tempo real no cliente.
6. **API / Serviço JoyForce** — aplica validações de regras de negócio (`RF-01`–`RF-11`) e transações do ciclo de vida da sessão.
7. **Banco de Dados (PostgreSQL)** — armazena pacientes, sessões, repetições, configurações de exercício e avaliações.

---

## 4. Diagrama de Contexto — Quem está dentro e quem está fora?

- **Dentro:** o **Software JoyForce** (responsável por validações, controle de estado, cálculo de repetições e armazenamento comparável).
- **Fora, interagindo diretamente:** `Fisioterapeuta`, `Paciente` e `Dispositivo JoyForce`.
- **Fora do escopo da versão 1 (ERS §4.4):** `SUS`, `Prontuário Hospitalar (EHR)` e `Convênios` (sem integração externa), além de stakeholders indiretos (`Clínica / centro de reabilitação` e `Familiar / cuidador`), que são afetados mas não operam o sistema.

```mermaid
flowchart LR
    FISIO["Fisioterapeuta (Ator Principal)"]
    PAC["Paciente (Ator Direto)"]
    HW["Dispositivo JoyForce (Hardware Externo)"]

    subgraph FRONTEIRA["Dentro da Fronteira do Sistema"]
        SYS["Software JoyForce — Acompanhamento de Reabilitacao"]
    end

    subgraph FORA["Fora do Escopo v1 — Sem Integracao"]
        SUS["SUS / Prontuario / Convenios"]
        IND["Clinica e Familiar / Cuidador"]
    end

    FISIO -->|"Cadastro, busca, conexao, calibracao, config. e encerramento"| SYS
    SYS -->|"Status conectado/calibrado, contagens, avaliacoes e comparacao"| FISIO

    PAC -->|"Movimento fisico sobre a mesa"| HW
    PAC -->|"Consulta do proprio historico e progresso"| SYS
    SYS -->|"Feedback visual durante e apos o exercicio"| PAC

    HW -->|"Identificacao e amostras X/Y (50 Hz)"| SYS
    SYS -->|"Solicitacao de conexao e controle de captura"| HW

    SUS -.->|"Sem troca de dados na v1"| SYS
    IND -.->|"Afetados, nao operam o sistema"| SYS
```

---

## 5. Diagramas de Sequência por Caso de Uso

Cada diagrama abaixo foca em um único Caso de Uso para facilitar a leitura em documentação e apresentações.

### 5.1 `UC-01` — Cadastrar paciente (`RF-01`, `RF-06`)

```mermaid
sequenceDiagram
    actor Fisio as Fisioterapeuta
    actor Pac as Paciente
    participant UI as Interface Web
    participant API as API JoyForce
    database DB as Banco PostgreSQL

    Fisio->>Pac: Solicita dados cadastrais
    Pac-->>Fisio: Informa nome, nascimento, lesao e telefone
    Fisio->>UI: Preenche e envia formulario de cadastro
    UI->>API: POST cadastro de paciente

    alt Campo obrigatorio ausente ou invalido (ex.: data futura ou telefone != 10-11 digitos)
        API-->>UI: Erro de validacao por campo (nada gravado)
        UI-->>Fisio: Destaca campos invalidos para correcao
    else Campos validos
        API->>DB: Verifica paciente com mesmo nome completo e data de nascimento
        alt Possivel duplicidade encontrada
            DB-->>API: Registro homonimo localizado
            API-->>UI: Alerta de possivel duplicidade (solicita confirmacao explicita)
            alt Fisioterapeuta confirma prosseguir
                Fisio->>UI: Confirma novo cadastro
                UI->>API: Reenvia cadastro com confirmacao
                API->>DB: Grava paciente com codigo unico
                DB-->>API: Paciente salvo
                API-->>UI: Confirmacao de cadastro
                UI-->>Fisio: Exibe confirmacao e abre ficha do paciente
            else Fisioterapeuta nao confirma
                UI-->>Fisio: Cancela operacao (nenhum cadastro criado)
            end
        else Sem duplicidade
            API->>DB: Grava paciente com codigo unico
            DB-->>API: Paciente salvo
            API-->>UI: Confirmacao de cadastro
            UI-->>Fisio: Exibe confirmacao e abre ficha do paciente
        end
    end
```

---

### 5.2 `UC-02` — Preparar JoyForce (`RF-02`, `RF-03`)

```mermaid
sequenceDiagram
    actor Fisio as Fisioterapeuta
    participant UI as Interface Web
    participant Motor as Motor de Movimento
    participant HW as Dispositivo JoyForce
    participant API as API JoyForce
    database DB as Banco PostgreSQL

    Fisio->>UI: Seleciona paciente e solicita conexao
    UI->>HW: Solicita conexao (prazo de 3,0 s)

    alt Resposta recebida em ate 3,0 s (inclusivo)
        HW-->>UI: Confirmacao e identificacao do dispositivo
        UI-->>Fisio: Exibe estado "Conectado" e libera calibracao (RF-03)

        Fisio->>UI: Inicia calibracao com dispositivo em repouso sobre a mesa
        loop Coleta em repouso >= 3,0 s (50 Hz)
            HW-->>Motor: Envia amostras X e Y (-1000 a +1000)
        end
        Motor->>Motor: Calcula offset de repouso e variacao maxima por eixo
        Motor->>API: Envia referencia, variacaoMax e duracaoMs

        alt Variacao <= +-50 unid. em cada eixo e duracao >= 3,0 s
            API->>DB: Registra offset e libera sessao (calibracao aceita)
            DB-->>API: OK
            API-->>UI: Calibracao aceita
            UI-->>Fisio: Libera configuracao e inicio do exercicio
        else Variacao > +-50 unid. em qualquer eixo
            API-->>UI: Calibracao rejeitada (nenhuma referencia aplicada)
            UI-->>Fisio: Mantem sessao bloqueada e solicita nova calibracao
        end

    else Resposta apos 3,0 s ou dispositivo ausente
        UI-->>Fisio: Exibe estado "Desconectado" e bloqueia a sessao
    end
```

---

### 5.3 `UC-03` — Realizar avaliação (`RF-04`, `RF-05`, `RF-07`, `RF-08`, `RF-09`, `T-01`)

```mermaid
sequenceDiagram
    actor Fisio as Fisioterapeuta
    actor Pac as Paciente
    participant UI as Interface Web
    participant Motor as Motor T-01
    participant HW as Dispositivo JoyForce
    participant API as API JoyForce
    database DB as Banco PostgreSQL

    Note over Fisio,DB: Pre-condicao: paciente selecionado, JoyForce conectado e calibrado

    Fisio->>UI: Configura exercicio (repeticoes-alvo, limiar, TMAX)
    UI->>API: Valida parametros (RF-07)

    alt Parametros fora das faixas permitidas
        API-->>UI: Recusa configuracao e informa intervalo aceito
        UI-->>Fisio: Preserva configuracao anterior
    else Parametros validos
        API->>DB: Salva configuracao da sessao
        DB-->>API: Sessao pronta
        Fisio->>UI: Inicia avaliacao

        loop Durante o exercicio (amostras a 50 Hz)
            Pac->>HW: Executa movimento sobre a mesa
            HW-->>Motor: Envia amostras em tempo real
            Motor->>Motor: Avalia Tabela T-01 (zona neutra, limiar, TMAX)

            alt Movimento valido (saiu da zona, atingiu limiar e voltou <= TMAX)
                Motor-->>UI: Incrementa contador (+1) e atualiza visualizacao (p95 <= 100 ms)
                UI->>API: Envia lote de repeticoes
                API->>DB: Grava repeticoes e recalcula maximos da sessao
            else Movimento invalido (sem limiar, sem saida da zona ou > TMAX)
                Motor-->>UI: Registra tentativa fora do padrao (nao conta)
                UI-->>Pac: Indica que o movimento nao entrou na contagem
            end
        end

        Fisio->>UI: Confirma encerramento da avaliacao (RF-09)
        UI->>API: Solicita conclusao com resultados da sessao (RF-08)

        alt Dados obrigatorios presentes e gravacao concluida
            API->>DB: Verifica quantidade de avaliacoes anteriores do paciente
            alt Zero avaliacoes anteriores
                API->>DB: Grava avaliacao classificada como "Inicial" (linha de base)
            else Uma ou mais avaliacoes anteriores
                API->>DB: Grava avaliacao classificada como "Acompanhamento"
            end
            DB-->>API: Avaliacao concluida
            API-->>UI: Exibe "Avaliacao salva" e resumo comparativo
            UI-->>Fisio: Mostra metricas e evolucao
            UI-->>Pac: Mostra feedback de progresso
        else Falha na gravacao ou dado obrigatorio pendente
            API-->>UI: Informa erro ou pendencia obrigatoria
            UI-->>Fisio: Mantem avaliacao em andamento ate correcao
        end
    end
```

---

### 5.4 `UC-04` — Consultar evolução (`RF-10`, `RF-11`)

```mermaid
sequenceDiagram
    actor Usuario as Fisioterapeuta ou Paciente
    participant UI as Interface Web
    participant API as API JoyForce
    database DB as Banco PostgreSQL

    Usuario->>UI: Abre historico do paciente
    UI->>API: Solicita historico de avaliacoes (RF-10)
    API->>DB: Busca avaliacoes concluidas do paciente (ordem decrescente)

    alt Nenhuma avaliacao encontrada
        DB-->>API: Lista vazia
        API-->>UI: Sem registros
        UI-->>Usuario: Exibe "Nenhuma avaliacao registrada"
    else Existe pelo menos 1 avaliacao concluida
        DB-->>API: Lista ordenada (mais recente primeiro)
        API-->>UI: Retorna historico
        UI-->>Usuario: Exibe lista de avaliacoes com data, tipo e resultados

        Usuario->>UI: Seleciona avaliacoes para comparacao (RF-11)

        alt Menos de 2 avaliacoes selecionadas
            UI-->>Usuario: Mantem apenas a visualizacao do historico
        else Avaliacoes pertencem a pacientes diferentes
            UI->>API: Solicita comparacao
            API-->>UI: Operacao recusada (pacientes diferentes)
            UI-->>Usuario: Exibe motivo da recusa
        else 2 a 5 avaliacoes validas do mesmo paciente
            UI->>API: Solicita comparacao
            API->>API: Calcula diferencas em relacao a avaliacao mais antiga selecionada
            API-->>UI: Tabela e serie comparativa
            UI-->>Usuario: Exibe valores por sessao e evolucao acumulada
        end
    end
```

---

## 6. Resumo Consolidado dos Blocos `alt`

| Ponto de decisão (`alt`) | Caminho principal | Caminho alternativo (`else`) | Rastreabilidade |
|---|---|---|---|
| **Validação de cadastro** | Campos válidos e sem homônimo → grava paciente com código único | Campo inválido → destaca erro e não grava; homônimo + mesma data → exige confirmação explícita | `RF-01` / `UC-01` |
| **Confirmação de conexão** | Dispositivo responde em `≤ 3,0 s` → `"Conectado"`, libera calibração | `> 3,0 s` ou ausente → `"Desconectado"`, bloqueia sessão | `RF-02` / `UC-02` |
| **Estabilidade na calibração** | Repouso `≥ 3,0 s` e variação `≤ ±50` unid. por eixo → salva offset e libera exercício | Variação `> ±50` unid. → rejeita referência e pede nova tentativa | `RF-03` / `UC-02` |
| **Configuração do exercício** | Parâmetros dentro das faixas → salva configuração | Fora das faixas → recusa, informa intervalo aceito e preserva anterior | `RF-07` / `UC-03` |
| **Validação da repetição (`T-01`)** | Saiu da zona neutra **+** atingiu limiar **+** voltou em `≤ TMAX` → conta `+1` | Faltou etapa ou excedeu `TMAX` → registra como inválida sem incrementar | `RF-05` / `T-01` |
| **Tipo da avaliação** | Paciente com `0` avaliações → classifica como **Inicial** | Paciente com `≥ 1` avaliação → classifica como **Acompanhamento** | `RF-04` / `UC-03` |
| **Conclusão da avaliação** | Dados presentes e gravação OK → `"Avaliação salva"` | Pendência ou falha de escrita → mantém em andamento e informa erro | `RF-08`, `RF-09` |
| **Histórico e comparação** | `2` a `5` avaliações do mesmo paciente → calcula diferenças vs. mais antiga | `0` avaliações → `"Nenhuma avaliação registrada"`; `< 2` → só histórico; pacientes distintos → recusa | `RF-10`, `RF-11` / `UC-04` |
