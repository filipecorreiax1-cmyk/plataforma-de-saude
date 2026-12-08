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
- Chamar um cidadão e confirmar que a fila muda para `CALLED`.
- Tentar encaminhar um cidadão que ainda está `WAITING`; a API deve responder 409.
- Encaminhar um cidadão `CALLED`; a fila deve mudar para `REFERRED`, registrar auditoria e manter o agendamento em `SCHEDULED`.
- Tentar devolver um cidadão `REFERRED` para `WAITING` ou `CALLED`; a API deve responder 409.
- Repetir uma ação sem mudança de estado; não deve gerar evento de auditoria duplicado.
- Chamar a rota antiga `PATCH /api/reception/check-ins/:id/complete`; a API deve responder 410 e não alterar Appointment nem ServiceRequest.
- Confirmar que consultas concluídas anteriormente continuam visíveis no histórico sem alteração.
- Confirmar que usuário de outra unidade não consegue alterar check-in, fila ou ausência.
- Na tela da recepção, confirmar indicadores de aguardando, chamados, encaminhados, atendidos e não comparecimentos.
- Confirmar que encaminhados não exibem ações para a recepção e que atendimentos historicamente concluídos não exibem ações de chamada ou encaminhamento.
- Em celular, confirmar que os indicadores permanecem legíveis, sem rolagem horizontal ou texto cortado.
- Confirmar que cada transição efetiva registra auditoria com o profissional responsável; falha de auditoria deve impedir a transição.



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

## 12. Pesquisa municipal e ficha administrativa da recepção
- Recepcionista autenticado e vinculado à unidade pesquisa cidadão por nome parcial com pelo menos duas letras.
- Pesquisar CPF com 11 dígitos ou CNS com 15 dígitos; a busca por documento deve ser exata, sem aceitar correspondência parcial.
- Confirmar que a busca retorna apenas cidadãos ativos e não expõe senha, hash, e-mail em resultados ou prontuário clínico.
- Confirmar que resultados exibem nome, nascimento quando informado, CPF/CNS mascarados e unidade de referência.
- Confirmar que a busca respeita o município da unidade e inclui cidadãos ainda sem unidade de referência definida.
- Abrir ficha administrativa e confirmar contato, unidade de referência, solicitações e histórico de agendamentos; não deve exibir dados clínicos.
- Confirmar que a visualização da ficha e a pesquisa geram eventos de auditoria.
- Tentar pesquisar sem unidade, com termo vazio ou muito curto; a API deve recusar.
- Tentar consultar unidade sem vínculo; a API deve responder 403.
- Confirmar que registros históricos permanecem intactos e que nenhum dado de produção foi alterado.

## 13. Cadastro assistido de cidadão pela recepção
- Criar cadastro com nome e sem CPF, CNS, e-mail ou telefone; deve ser permitido e ficar com situação cadastral pendente.
- Criar cadastro com CPF inválido; a API deve recusar.
- Criar cadastro com CNS informado que não tenha 15 dígitos; a API deve recusar.
- Informar CPF, CNS, e-mail ou combinação de nome e nascimento já existente; a API deve sinalizar possíveis duplicidades e não criar novo registro.
- Confirmar que duplicidade nunca provoca união automática de cadastros.
- Confirmar que a unidade de referência inicial é a unidade selecionada pela recepção, com município gravado.
- Confirmar que a origem do cadastro fica registrada como recepção e que a auditoria identifica o profissional.
- Confirmar que contas criadas pela recepção sem credenciais não conseguem autenticar; login existente continua funcionando.
- Confirmar que os quatro passos permitem avançar e voltar sem perder os dados digitados.
- Confirmar que a revisão final exige confirmação explícita antes de salvar.
- Confirmar que cadastro assistido não registra consentimento de privacidade em nome do cidadão.
- Confirmar que o cadastro fica disponível na pesquisa municipal e que os dados ausentes aparecem como pendências.


## 14. Administração territorial dos ACS
- [ ] Somente administrador consegue consultar e cadastrar territórios.
- [ ] Território só pode ser criado em unidade ativa.
- [ ] Não permitir nomes duplicados de território na mesma unidade.
- [ ] Microárea deve pertencer a território ativo de unidade ativa.
- [ ] Não permitir código duplicado de microárea no mesmo território.
- [ ] ACS deve estar ativo e vinculado à mesma unidade da microárea.
- [ ] Impedir que um ACS tenha duas microáreas ativas simultaneamente.
- [ ] Impedir que uma microárea tenha dois ACS responsáveis simultaneamente.
- [ ] Encerrar atribuição sem apagar o histórico anterior.
- [ ] Registrar auditoria de criação e atribuição/encerramento.
- [ ] Conferir a listagem e os formulários em celular e desktop.
- [ ] Executar testes autenticados após aplicar a migration ACS somente na base isolada de testes.


## 15. Painel de campo do ACS: domicílios, famílias e visitas
Executar somente na prévia com banco isolado e cidadãos fictícios.
- [ ] ACS sem microárea ativa recebe acesso negado e não visualiza dados territoriais.
- [ ] ACS atribuído visualiza apenas a microárea ativa, território e unidade correspondentes.
- [ ] ACS não consegue listar, consultar ou alterar domicílios de outra microárea alterando IDs na URL.
- [ ] Cadastrar domicílio exige endereço válido e associa automaticamente à microárea ativa.
- [ ] Criar família exige domicílio ativo da própria microárea.
- [ ] Pesquisar cidadão retorna apenas identificação administrativa mínima, com CPF/CNS mascarados e sem prontuário ou contato privado.
- [ ] Busca por nome parcial retorna somente cidadãos já vinculados a domicílios da microárea ativa.
- [ ] Busca parcial só moradores vinculados à microárea atual.
- [ ] Cidadão já vinculado a domicílio/família da microárea continua aparecendo na busca local mesmo que o campo município do cadastro esteja vazio; o vínculo territorial é a referência para a busca local.
- [ ] Busca exata de cidadão fora da microárea exige município compatível com a unidade do ACS; se o município da unidade estiver vazio, a API bloqueia a pesquisa externa e informa a necessidade de correção cadastral.
- [ ] Para localizar cadastro fora da microárea, exigir nome completo exato ou CPF/CNS completo; nunca retornar listagem municipal por nome parcial.
- [ ] Resultados externos exibem apenas identificação administrativa mínima e indicam “Cadastro de outra área do município”, sem expor unidade específica.
- [ ] Tentativa de pesquisar cidadãos de outro município não retorna registros.
- [ ] Pesquisa registra evento de auditoria; cidadão de outra área não pode ser tratado como morador local sem confirmação e atualização territorial.

- [ ] Vincular cidadão à família exige cidadão ativo do município e família da microárea atribuída.
- [ ] Impedir que um cidadão já vinculado a uma família ativa de outra microárea seja associado diretamente; exigir confirmação e atualização territorial para evitar duplicidade entre áreas.
- [ ] Se a pesquisa não localizar cidadão, ACS pode iniciar cadastro municipal básico sem credenciais, com origem ACS e situação pendente.
- [ ] Cadastro básico ACS valida CPF/CNS quando informados, verifica possíveis duplicidades e nunca une registros automaticamente.
- [ ] Cadastro iniciado pelo ACS fica disponível à recepção para complementação e não permite login do cidadão sem credenciais.
- [ ] Impedir vínculo duplicado do mesmo cidadão na mesma família.
- [ ] Definir responsável familiar não deixa dois responsáveis ativos na mesma família.
- [ ] Registrar visita valida domicílio e família pertencentes à mesma microárea.
- [ ] Resultado da visita aceita somente realizada, morador ausente, recusada, retorno necessário ou endereço não localizado.
- [ ] Pendência de retorno exige data prevista; histórico preserva observações e autor da visita.
- [ ] Retornos pendentes, inclusive os agendados para datas futuras, aparecem na contagem até serem resolvidos.
- [ ] ACS consegue marcar retorno como resolvido somente em visita própria da microárea ativa; a ação gera auditoria e preserva a visita original.
- [ ] Retorno resolvido deixa de ser contado como pendente e permanece identificado no histórico com data/hora da resolução.
- [ ] Repetir a resolução ou tentar resolver visita de outro ACS/microárea deve ser recusado sem alterar o histórico.
- [ ] Histórico mostra somente visitas registradas pelo ACS na microárea ativa.
- [ ] Desativar/transferir ACS não apaga domicílios, famílias, vínculos ou visitas anteriores.
- [ ] Ações de cadastro, vínculo familiar, pesquisa e visita geram auditoria.
- [ ] Interface funciona em celular e desktop; formulários e listas sem rolagem horizontal.


## 16. Situação e histórico dos domicílios ACS
- [ ] ACS atribuído consegue atualizar situação de domicílio da própria microárea para ativo, não localizado, desocupado ou mudança de endereço.
- [ ] A API rejeita qualquer situação fora da lista permitida.
- [ ] ACS não consegue alterar situação de domicílio de outra microárea, mesmo informando o ID diretamente.
- [ ] Alterar a situação gera auditoria com o ACS responsável e o domicílio afetado.
- [ ] Repetir a situação atual não cria evento de auditoria desnecessário.
- [ ] Alterar situação não apaga nem modifica visitas anteriores, famílias ou vínculos de cidadãos.
- [ ] Domicílio não ativo não pode receber novas famílias; confirmar que a regra existente continua aplicada.
- [ ] Após atualizar a página, a situação salva continua visível no painel do ACS em celular e desktop.
- [ ] Reativar um domicílio preserva os registros anteriores e permite novas operações conforme as regras vigentes.


## 17. Transferência territorial e histórico de domicílios ACS
- [ ] Somente ADMIN consegue transferir um domicílio para outra microárea ativa.
- [ ] A API exige justificativa e registra usuário responsável e data/hora.
- [ ] A transferência atualiza a microárea atual do domicílio e cria um registro histórico imutável.
- [ ] A transferência para a mesma microárea é recusada.
- [ ] A transferência para microárea ou território inativo é recusada.
- [ ] A transferência entre municípios diferentes é recusada por esta operação.
- [ ] Se o município de origem ou destino não estiver cadastrado, a transferência é bloqueada até a administração completar os dados da unidade.
- [ ] O histórico lista origem, destino, responsável, justificativa e data/hora em ordem decrescente.
- [ ] As famílias, membros e dados do domicílio permanecem vinculados após a transferência.
- [ ] Visitas antigas mantêm microárea e ACS originais; não são reatribuídas ao novo ACS.
- [ ] O novo ACS passa a visualizar o domicílio em sua microárea; o ACS anterior deixa de vê-lo na lista atual.
- [ ] Duas transferências concorrentes não deixam o domicílio em estado contraditório; conflito exige atualização e nova tentativa.
- [ ] Auditoria é criada na mesma transação da transferência.


## 18. Prazo de resposta das propostas ao cidadão
- [ ] A recepção só consegue consultar opções e enviar proposta dentro do expediente da unidade.
- [ ] O prazo da proposta termina às 12:00 do dia corrido seguinte ao envio, inclusive quando cair em sábado, domingo ou feriado.
- [ ] Confirmar que uma proposta enviada na sexta-feira vence no sábado às 12:00, sem prorrogação para segunda-feira.
- [ ] Confirmar que uma proposta enviada no sábado (quando a unidade estiver aberta) vence no domingo às 12:00.
- [ ] O cidadão consegue aceitar ou recusar pelo portal fora do expediente da unidade, até o prazo.
- [ ] Após 12:00 do dia seguinte, a proposta expira e a capacidade reservada é liberada.
- [ ] A interface e as mensagens da API informam claramente o prazo como “12h do dia seguinte”.


## 19. Integridade do ciclo de propostas e auditoria
- [ ] Enviar uma proposta durante o expediente e confirmar que o status muda para `PROPOSAL_SENT`, com profissional, período, horário e prazo gravados.
- [ ] Confirmar que a proposta aparece apenas para o cidadão dono da solicitação.
- [ ] Aceitar a proposta antes do prazo: deve criar exatamente um Appointment e mudar a solicitação para `CONFIRMED`.
- [ ] Repetir a aceitação ou tentar aceitar depois da confirmação: deve responder 409 e não criar outra consulta.
- [ ] Recusar uma proposta: deve mudar para `CANCELLED`, preservar o motivo e liberar a capacidade reservada.
- [ ] Deixar uma proposta vencer: deve mudar para `EXPIRED` e liberar a capacidade reservada.
- [ ] Depois de recusar ou expirar, confirmar que outro cidadão pode receber proposta para a capacidade liberada.
- [ ] Tentar aceitar uma proposta após o prazo, mesmo antes da execução do processo agendado de expiração: a própria resposta deve expirar a solicitação e não criar consulta.
- [ ] A expiração detectada durante a resposta tardia também deve criar `SERVICE_REQUEST_PROPOSAL_EXPIRED` na mesma transação; simular falha de auditoria e confirmar rollback.
- [ ] Simular falha ao gravar AuditEvent durante envio, recusa e aceite: a transação deve reverter a mudança de status e, no aceite, também impedir a criação da consulta.
- [ ] Confirmar que a aceitação cria os dois eventos de auditoria (confirmação da solicitação e criação da consulta) na mesma transação.
- [ ] Confirmar que cada proposta expirada automaticamente gera o evento `SERVICE_REQUEST_PROPOSAL_EXPIRED` na mesma transação que libera a capacidade.
- [ ] Enviar duas propostas concorrentes para a última vaga do mesmo período: somente uma deve ser aceita.
- [ ] Enviar propostas simultâneas para horários sobrepostos do mesmo médico em escalas diferentes: somente uma reserva deve avançar.
- [ ] Aceitar propostas simultâneas para horários sobrepostos do mesmo médico em escalas diferentes: somente uma consulta deve ser confirmada.
- [ ] Confirmar que a mesma pessoa não consegue manter propostas conflitantes simultâneas com profissionais/unidades diferentes.
- [ ] Confirmar que os registros antigos de consulta e os dados existentes permanecem inalterados.
