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

## Confirmação do atendimento, liberação de novos pedidos e avaliação

Decisões aprovadas pelo responsável pelo projeto:

- A recepção registra a **chegada confirmada** do cidadão. Esse registro não significa que a consulta já foi realizada.
- O atendimento percorre suas etapas (recepção, triagem quando indicada e atendimento profissional).
- A conclusão é registrada separadamente por profissional/equipe autorizada, com autoria e data/hora. Não permitir que o próprio cidadão marque o atendimento como concluído.
- Estados operacionais devem distinguir, no mínimo: aguardando, em atendimento, concluído, não compareceu e cancelado. A modelagem final deve evitar sobrepor esses estados aos estados da solicitação digital.
- Uma solicitação digital aceita só pode ser considerada atendimento concluído depois da conclusão real do atendimento vinculado; a aceitação da proposta, por si só, não conclui o atendimento.
- Para evitar duplicidade, o cidadão pode manter **uma solicitação ativa por categoria de serviço**. Uma solicitação de consulta em andamento não bloqueia uma solicitação de vacinação, por exemplo. A regra deve ser aplicada no servidor, com proteção transacional contra envios simultâneos; não depender apenas de validação no navegador.
- Quando a solicitação deixa de estar ativa por conclusão, recusa ou expiração, o cidadão pode fazer novo pedido daquela categoria. O histórico permanece acessível e não é apagado.
- A avaliação é opcional e só é oferecida depois de atendimento efetivamente concluído. Não é solicitada após simples chegada, proposta aceita, falta ou cancelamento.
- A avaliação será vinculada a um atendimento real e à unidade correspondente, com nota de 1 a 5 e comentário opcional. Deve ser permitida no máximo uma avaliação por atendimento.
- A avaliação não bloqueia novos pedidos. A publicação pública deve ocultar a identidade e qualquer dado clínico, validar/moderar texto e impedir que a unidade altere ou apague avaliações negativas. Regras de resposta institucional e denúncia poderão ser planejadas separadamente.
- As avaliações públicas medem a experiência na unidade (acolhimento, organização e orientação), não substituem avaliação clínica e não devem expor ou ranquear profissionais individualmente.

## Separação entre os dois caminhos de entrada

- **Solicitação digital:** começa no portal e permanece na área de acompanhamento. Só gera agendamento quando o cidadão aceita uma proposta válida. Não é chegada presencial.
- **Atendimento presencial espontâneo:** começa na recepção da unidade e gera ficha/episódio presencial próprio. Não cria automaticamente solicitação digital nem agendamento.
- Os dois caminhos podem estar vinculados ao mesmo cadastro administrativo de cidadão, mas suas filas, estados e registros não devem ser misturados.
- Se o cidadão chegar à unidade enquanto tiver uma solicitação digital em aberto, a interface poderá alertar a equipe para verificar e relacionar os registros; não converter, fechar ou duplicar automaticamente.

## Próxima sequência técnica

1. Fechar o modelo aditivo que separa cadastro administrativo de paciente, conta de acesso, atendimento presencial, chegada, triagem, conclusão e avaliação.
2. Definir transições válidas de estado e autorização por função/unidade antes de criar endpoints.
3. Criar migração aditiva apenas no banco isolado de testes; manter os modelos e registros existentes.
4. Implementar APIs com transações, idempotência, auditoria e controle de acesso por unidade.
5. Construir telas separadas para recepção, enfermagem e acompanhamento/avaliação do cidadão.
6. Testar duplicidade, concorrência, isolamento entre cidadãos, estados inválidos, privacidade e elegibilidade de avaliação.


## Modelo aditivo preparado

A primeira versão do modelo foi adicionada ao Prisma e à migração de testes:

- `PatientRecord`: cadastro administrativo do cidadão, separado da conta `User`; vínculo com conta do portal é opcional para permitir atendimento presencial de quem não tem login.
- `InPersonEncounter`: episódio presencial independente, com unidade, tipo de serviço, motivo, chegada, estado e autoria da confirmação.
- `TriageRecord`: registros versionados de triagem, separados por profissional e horário; uma correção cria nova versão, não apaga o registro anterior.
- `EncounterEvent`: trilha de eventos e encaminhamentos do episódio.
- `PatientAddressChange`: pedido de mudança de endereço com fotografia do endereço anterior e proposta nova, autor, revisor e decisão. O endereço vigente só deve ser atualizado após confirmação autorizada.
- `PatientReview`: uma avaliação por episódio concluído, nota limitada no banco entre 1 e 5, comentário opcional e estado de moderação.

Proteção planejada para identificadores: os campos `cpfLookupHash` e `susLookupHash` são destinados a hashes HMAC com segredo dedicado; não guardar CPF ou Cartão SUS em texto puro nesse novo cadastro. Os campos finais servem apenas para exibição mascarada. A implementação do segredo, criação/associação de cadastros e validação de identidade ainda precisa ser feita antes de permitir cadastro real.

## Situação técnica desta etapa

- Modelos Prisma e migração SQL aditiva estão no branch `feat/reception-triage-workflow`.
- A geração do Prisma já passou em uma implantação de preview anterior à última inclusão do histórico de endereço.
- A última implantação, commit `e2d69895663a33a3f52186b22497fbfd0b4991dd`, está em fila/validação; ainda não declarar a versão final validada até confirmar o resultado.
- A migração ainda não foi aplicada ao banco isolado de testes.
- Endpoints, telas, transições autorizadas, avaliação pública e testes de ponta a ponta ainda não foram implementados.
- O banco oficial não recebeu esta migração; não houve alteração de produção nesta etapa.
