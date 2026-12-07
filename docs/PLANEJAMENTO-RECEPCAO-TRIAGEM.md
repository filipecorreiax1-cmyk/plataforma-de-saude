# Planejamento técnico — Recepção e triagem do Saúde Perto

## Objetivo e limites

Implementar, primeiro no ambiente de testes, o fluxo presencial da unidade de saúde. A recepção organiza a entrada e os encaminhamentos; a enfermagem realiza e registra a triagem quando indicada; a recepção recebe a conclusão e mantém o cidadão aguardando o próximo encaminhamento. A etapa médica será planejada e implementada separadamente.

Não alterar o ambiente oficial durante esta fase. Não apagar, converter ou sobrescrever agendamentos, históricos, contas ou filas existentes.

## Fluxo presencial acordado

1. **Chegada e identificação — recepção**
   - Cidadão apresenta documento com foto e CPF; Cartão SUS na rede pública ou carteirinha do convênio na rede particular, quando aplicável.
   - Recepção localiza cadastro existente ou inicia cadastro.
   - Confere os dados administrativos e registra o motivo da visita com as palavras do cidadão, de forma clara, sem diagnóstico.
   - Consulta apenas informações de saúde estritamente necessárias e autorizadas para a função.
   - A alteração de endereço é registrada como solicitação pendente; o endereço atual permanece vigente até confirmação por pessoa/equipe autorizada.

2. **Encaminhamento para triagem ou fluxo direto**
   - A triagem pode ser realizada quando indicada pela equipe/protocolo ou dispensada quando não necessária.
   - A recepção pode continuar atendendo outras pessoas enquanto uma triagem está em andamento.
   - Cada atendimento tem identificador próprio; nenhuma ficha pode ser reaproveitada para outra pessoa.

3. **Triagem — enfermagem**
   - Área/painel próprio, com autenticação individual e vínculo à unidade.
   - Acesso apenas às informações necessárias para a avaliação, incluindo relato inicial e histórico relevante autorizado.
   - Registro, quando realizado, de pressão arterial, temperatura, peso, altura, sintomas e observações.
   - A triagem fica vinculada à ficha e ao profissional que a registrou, com data/hora.
   - Ao concluir, a enfermagem devolve a ficha à recepção; não encaminha diretamente ao médico nesta fase.
   - Se a triagem não for realizada, o sistema registra explicitamente que foi dispensada/não indicada, sem inventar medições.

4. **Retorno e espera — recepção**
   - A recepção recebe a ficha atualizada e o estado da triagem.
   - O cidadão aguarda até a equipe organizar o próximo encaminhamento.
   - As filas devem ser separadas por tipo de serviço/etapa (consulta, vacinação e outros fluxos definidos), não uma fila única que misture atividades incompatíveis.
   - A ordem de chegada organiza a espera dentro de cada fluxo, mas não impede prioridade clínica definida por profissional habilitado, conforme protocolo institucional.

5. **Vacinação**
   - Fluxo próprio, separado da triagem para consulta.
   - Registrar conferência da carteira física ou histórico digital disponível por integração oficial autorizada.
   - Registrar verificação de documentos especiais quando exigidos pelo protocolo aplicável.
   - Perguntas de segurança e avaliação clínica devem ser feitas por profissional habilitado; recepção não decide contraindicação nem indicação clínica.
   - Não presumir integração direta com e-SUS/Meu SUS Digital sem API, credencial e autorização formal.

6. **Etapa médica futura**
   - A recepção encaminhará ao médico a identificação, o motivo relatado e os dados de triagem quando houver.
   - A definição de disponibilidade, chamada e painel médico fica para fase posterior.
   - O médico poderá registrar sua própria avaliação e corrigir/atualizar informação clínica da triagem, mas nunca apagar silenciosamente o registro original da enfermagem. O sistema deverá manter versões/autoria/data-hora e distinguir triagem de avaliação médica.

## Segurança e privacidade obrigatórias

- Acesso por função e por vínculo ativo com a unidade; negar acesso fora da unidade atribuída.
- Menor privilégio: recepção não recebe acesso irrestrito ao prontuário; enfermagem vê apenas dados necessários à triagem.
- Autenticação forte dos profissionais (2FA já existente deve ser mantido).
- Auditoria de leitura/alteração de dados sensíveis e de cada encaminhamento/retorno.
- Histórico de endereço e de mudanças não pode ser apagado ou sobrescrito silenciosamente.
- Não armazenar imagens de documentos sem necessidade e base legal/procedimento definido; preferir registrar conferência e dados mínimos.
- Validar dados no servidor, não confiar em campos enviados pelo navegador.
- Evitar vazamento de CPF, Cartão SUS, sintomas e sinais vitais em logs, mensagens de erro ou telas de acesso geral.
- Salvamento transacional e proteção contra duplo clique/dupla submissão; fichas concorrentes devem permanecer isoladas.
- Backup, recuperação, expiração de sessão e testes de autorização antes de qualquer publicação.

## Arquitetura a revisar antes de codificar

O sistema atual possui o modelo User com dados de login e ReceptionCheckIn ligado a Appointment. A fila existente foi criada para chegada de agendamento e não representa todo atendimento presencial sem horário marcado.

Antes de ampliar o banco, revisar a separação entre:
- identidade/conta de acesso do cidadão;
- cadastro administrativo de paciente, inclusive cidadão sem conta no portal;
- episódio/ficha de atendimento presencial;
- triagem clínica versionada;
- fila por serviço/etapa;
- solicitações digitais já existentes, que continuam distintas de presença física.

Não forçar cidadão sem conta a criar credencial de portal nem armazenar senha fictícia. Não converter automaticamente ServiceRequest em atendimento presencial. Não criar Appointment apenas porque o cidadão chegou à unidade.

## Decisões ainda pendentes (não presumir)

- Campos obrigatórios e processo de conferência para novo cadastro; CPF/Cartão SUS e regras para crianças, responsáveis e pessoas sem documento.
- Dados de endereço e quais comprovantes serão aceitos; quem pode confirmar e como fica a associação territorial futura com ACS.
- Prazo/protocolo que determina quando uma triagem anterior está desatualizada.
- Protocolo institucional de classificação de prioridade e quem pode atribuí-la. Não automatizar classificação clínica.
- Quem realiza cada atividade de vacinação e quais verificações são exigidas por tipo de vacina.
- Se haverá perfis separados para enfermeiro e técnico de enfermagem; não atribuir permissões clínicas sem validação institucional.
- Como será a fila por serviço e o procedimento de chamada, retorno à fila, desistência e ausência.
- Como a rede particular e a pública variam em documentos e cadastros.

## Estratégia de entrega

1. Revisar os modelos, endpoints e telas existentes.
2. Fechar o modelo de dados sem quebrar os registros atuais.
3. Implementar migrações aditivas e APIs com autorização por unidade.
4. Criar painéis separados de recepção e enfermagem.
5. Testar concorrência, isolamento de fichas, auditoria, acessos e fluxos de retorno.
6. Testar com contas fictícias exclusivas do banco de testes.
7. Só após aprovação explícita, preparar atualização do ambiente oficial com backup e plano de migração.

## Estado inicial

- Branch de trabalho: feat/reception-triage-workflow
- Base: feat/patient-service-request-flow
- Nenhuma alteração foi feita no ambiente oficial ou no banco de produção nesta fase.