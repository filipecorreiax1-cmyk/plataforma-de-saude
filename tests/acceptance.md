# Roteiro de testes de aceitação

Executar em ambiente de teste com banco PostgreSQL separado e dados fictícios. Não usar CPF, Cartão SUS ou prontuários reais.

## 1. Cadastro
- Tentar cadastrar paciente com CPF inválido: a API deve responder 400.
- Cadastrar CPF válido.
- Tentar cadastrar o mesmo CPF novamente: deve responder 409.
- Confirmar que a senha armazenada é hash bcrypt e nunca aparece na resposta.

## 2. Agendamento concorrente
- Como ADMIN, cadastrar um médico e criar um horário futuro em `POST /api/admin/slots`.
- Fazer duas solicitações simultâneas de `POST /api/appointments` com o mesmo `slotId), usando dois pacientes.
- Apenas uma deve receber 201; a outra deve receber 409.
- Cancelar a consulta confirmada; o horário deve voltar a aparecer como disponível.

## 3. Autenticação
- Fazer logout e chamar `GET /api/appointments`: deve retornar 401.
- Entrar com paciente e confirmar que /api/appointments retorna somente os agendamentos daquele paciente.
- Profissional sem 2FA ativo não deve conseguir entrar.
- Profissional com TOTP válido deve conseguir entrar.

## 4. Responsividade e acessibilidade
- Testar em viewport de 320px, 375px, 768px e desktop.
- Verificar ausência de rolagem horizontal, campos legíveis, botões utilizáveis e diálogos que cabem na tela.
- Navegar apenas pelo teclado e verificar foco visível e link “Pular para o conteúdo”.
- Testar com leitor de tela e zoom de 200%.

## 5. Segurança de rotas
- Tentar acessar /api/staff/patients sem login: 401.
- Logado como PATIENT, tentar acessar /api/staff/patients: 403.
- Logado como DOCTOR, verificar que a listagem contém somente pacientes com consulta vinculada àquele médico.
- Logado como PATIENT A, tentar cancelar agendamento do PATIENT B: 403.
- Confirmar CPF e Cartão SUS mascarados em respostas de listagem.

## Resultado
Registrar ambiente, navegador, data, resultado esperado/obtido e evidência de cada teste. Os testes automatizados atuais cobrem apenas CPF e mascaramento; este roteiro de integração ainda precisa ser executado após configurar o banco e os usuários de teste.


## 6. Calendário com finais de semana configuráveis
- Confirmar que uma unidade recém-configurada mantém sábado e domingo desativados por padrão.
- Habilitar sábado com expediente 08:00–12:00 e domingo com expediente 09:00–13:00; salvar e recarregar a tela para confirmar que os horários são independentes.
- Publicar período médico no sábado com capacidade 12 e no domingo com capacidade 5; confirmar que cada data respeita sua própria capacidade.
- Tentar publicar período em sábado/domingo sem expediente ativo: a API deve responder 409.
- Agendar até esgotar a capacidade do sábado; confirmar que o domingo continua com vagas próprias.
- Registrar fechamento em sábado com atendimento marcado: deve ser recusado e nenhum agendamento pode ser perdido.
- Confirmar que dias úteis continuam com os horários padrão e não são alterados ao habilitar o fim de semana.


## 7. Fluxo de atendimento da recepção
Executar em ambiente de teste com usuários e agendamentos fictícios.
- Confirmar que a recepção vinculada à unidade consegue consultar somente os agendamentos e a fila daquela unidade.
- Confirmar chegada de um agendamento de hoje; deve gerar uma única senha sequencial.
- Repetir o check-in do mesmo agendamento; deve ser recusado sem gerar outra senha.
- Tentar registrar ausência antes do horário do agendamento; a API deve recusar.
- Após o horário, registrar não comparecimento de um agendamento sem check-in; ele deve deixar a lista de pendentes e ficar com status `NO_SHOW`.
- Tentar registrar ausência de um agendamento que já teve check-in; a API deve recusar.
- Chamar um paciente e finalizar o atendimento; o agendamento deve ficar com status `COMPLETED` e continuar visível no histórico da fila do dia.
- Tentar finalizar atendimento antes de chamar o paciente; a API deve recusar.
- Depois de finalizar o atendimento, tentar alterar o estado da fila (por exemplo, voltar para aguardando); a API deve recusar e preservar o registro como atendido.
- Repetir a mesma ação de chamar paciente sem mudança de estado; não deve gerar evento de auditoria duplicado.
- Confirmar que usuário de outra unidade não consegue alterar check-in, fila ou ausência.
- Na tela da recepção, confirmar os indicadores de aguardando, chamados, atendidos e não comparecimentos.
- Confirmar que a fila separa os pacientes por situação e que registros finalizados não exibem ações de chamada ou finalização.
- Em celular, confirmar que os indicadores aparecem em duas colunas, sem rolagem horizontal ou texto cortado.
- Confirmar que cada ação registra evento de auditoria com o profissional responsável.


## 8. Solicitações de atendimento do cidadão (nova etapa)
Executar somente em ambiente de teste, com pacientes e unidades fictícios.
- Entrar como paciente A e enviar uma solicitação de atendimento para uma unidade ativa.
- Confirmar que o sistema informa que a solicitação foi recebida e que isso não representa consulta/agendamento confirmado.
- Confirmar que a solicitação aparece em “Minhas solicitações” do paciente A.
- Entrar como paciente B e tentar consultar a solicitação de A: a API deve responder 404/403 sem revelar dados.
- Entrar como recepcionista vinculado à unidade escolhida e confirmar que a solicitação aparece na lista de triagem dessa unidade.
- Entrar como recepcionista de outra unidade e confirmar que não consegue consultar nem alterar a solicitação.
- Atualizar a solicitação para “em análise” e depois para um estado de encaminhamento, registrando a orientação e o profissional responsável.
- Confirmar que o paciente A vê o novo estado e a orientação após atualizar a página.
- Confirmar que a solicitação não cria Appointment, check-in, senha de fila nem reserva de capacidade médica.
- Confirmar que CPF e Cartão SUS não são exibidos na lista de solicitações quando não forem necessários.
- Confirmar que agendamentos já existentes, cancelamento, histórico, check-in, fila, chamada e finalização continuam funcionando.
- Confirmar que campos de descrição têm limite de tamanho e que categorias/estados inválidos são rejeitados pela API.
- Confirmar que a prévia desta branch usa somente a branch Neon isolada `test-patient-service-requests`, nunca a branch `production`.
- Confirmar nos logs de build da prévia que não há execução de `prisma migrate deploy`; migrações de teste devem ser aplicadas explicitamente no banco isolado.
- Confirmar que o build de produção só aplica migrações depois da aprovação e integração da alteração no fluxo oficial.


## 9. Nova experiência do cidadão
- Confirmar que a página inicial não oferece mais botão/cartão para iniciar agendamento como caminho de entrada.
- Confirmar que o menu do cidadão leva a “Minhas solicitações”.
- Enviar uma solicitação e verificar seu acompanhamento na página inicial e no painel da conta.
- Confirmar que o campo de descrição mantém altura fixa durante a digitação e permite rolagem interna quando o texto ultrapassa o espaço.
- Confirmar que a conta mostra solicitações e orientações antes de destacar atendimentos já confirmados.
- Confirmar que agendamentos existentes continuam visíveis e podem ser cancelados pelo próprio cidadão.
- Confirmar que a opção de alterar período não aparece mais na área segura do cidadão.
- Confirmar que o histórico antigo permanece consultável e que nenhuma solicitação nova cria agendamento automaticamente.
- Confirmar que a área interna da equipe e os fluxos administrativos de horários permanecem operacionais.


## 10. Busca municipal e unidade de referência do cidadão
Executar somente em ambiente de teste, com banco isolado e dados fictícios.
- Aplicar a migração aditiva que cria `PatientRecord.referenceHealthUnitId`; confirmar que fichas antigas permanecem com o campo nulo, sem atribuição automática.
- Como recepcionista vinculado à Unidade A, pesquisar pelo nome de um cidadão cuja unidade de referência seja a Unidade B; confirmar que a busca municipal localiza o cadastro e identifica claramente a Unidade B.
- Confirmar que a pesquisa por nome retorna somente cidadãos da municipalidade da unidade selecionada, mesmo quando a ficha está vinculada a outra unidade do mesmo município; cidadãos de outro município não devem aparecer.\n- Pesquisar por nome parcial com homônimos; confirmar que a API retorna uma lista limitada e que a recepção precisa selecionar a ficha correta, sem abrir automaticamente o primeiro resultado.
- Pesquisar por CPF válido e por Cartão SUS válido; confirmar também que documentos de cidadãos de outro município não são revelados pela recepção da unidade atual. confirmar que cada documento localiza a ficha correta e que a resposta exibe somente os quatro últimos dígitos, nunca o documento completo.
- Tentar pesquisar com CPF inválido, Cartão SUS com quantidade incorreta de dígitos ou nome com menos de três caracteres; confirmar resposta de validação sem revelar dados.
- Criar uma nova ficha durante o atendimento na Unidade A; confirmar que `referenceHealthUnitId` aponta para a Unidade A e que a resposta mostra nome e município da unidade.
- Criar ficha sem informar município; confirmar que o município da unidade de referência é usado como município inicial do cadastro.
- Tentar criar ficha como recepcionista sem vínculo com a unidade selecionada; confirmar resposta 403.
- Tentar criar ficha em unidade inativa; confirmar resposta 409.
- Confirmar que registros antigos sem unidade de referência aparecem como “pendente de regularização”, sem atribuição automática.
- Confirmar que a busca global não amplia permissões de alteração: check-in, fila e atendimento continuam restritos às unidades às quais o profissional está vinculado.
- Confirmar que as consultas de busca são registradas na auditoria e que a tela apresenta CPF/CNS mascarados, data de nascimento e unidade de referência.
