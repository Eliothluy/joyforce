# Limitações e ressalvas

Atualizado em 11/12/2026 para o entregável P3.

- **Cenário de ataque da Aula 14 não disponível:** o cenário da equipe vizinha não consta no repositório. Por decisão da equipe, o ADR 0001 usa como substituto declarado a inspeção cruzada recebida da Equipe 5 – System Lab (04/11/2026, ERS v0.1). Não é o cenário original e pode não cobrir os mesmos pontos de ataque.
- **Perguntas abertas da ERS v1.0 sem resposta:** P-01 (o transporte do protótipo precisa ser obrigatoriamente sem fio?), P-02 (quais medidas são indicadores clínicos validados?) e P-03 (qual RF corresponde ao Passo 3 da oficina da Aula 10?). Nenhuma foi respondida por conta própria.
- **Divergência README × ERS sinalizada, não resolvida:** o README coloca o paciente como usuário principal e descreve o hardware vestido no braço; a ERS coloca o fisioterapeuta como usuário principal e descreve o dispositivo deslizado sobre a mesa. Os modelos P3 seguem a ERS para requisitos e limiares; a divergência depende de decisão da equipe/professor.
- **Renderizador fora do repositório:** as imagens `.png`/`.svg` foram geradas com `@mermaid-js/mermaid-cli` instalado via `npx`; as fontes `.mmd` estão versionadas, mas o renderizador não é dependência declarada do projeto.
- **SD-01 extenso:** o fluxo único completo ocupa várias páginas quando exportado para A4. A legibilidade é preservada porque a imagem é escalada pela largura da folha; as fontes `.mmd` permitem reexportar em páginas separadas, se necessário.
- **Escopo clínico e de privacidade:** não há validação clínica, certificação médica, diagnóstico/prescrição automáticos nem LGPD completa — apenas o consentimento do RNF-05 foi modelado como boa prática de protótipo.
- **Data de entrega futura:** a capa do P3 registra v1.0 em 14/12/2026 conforme o plano; o rascunho foi emitido em 11/12/2026.
