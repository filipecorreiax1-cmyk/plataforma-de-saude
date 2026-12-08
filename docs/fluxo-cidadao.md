# Novo fluxo de acesso do cidadão — Saúde Perto

## Objetivo

Mudar somente a forma como o cidadão inicia o acesso aos serviços. O ponto de partida passa a ser a necessidade do cidadão (o serviço que procura), e não a busca por um médico ou por um período disponível.

O portal continua complementar ao atendimento presencial e não promete consulta, vaga ou prazo antes da confirmação da unidade.

## O que deve permanecer funcionando

- Cadastro, autenticação e sessão do paciente.
- Cadastro e gestão de unidades, profissionais e vínculos.
- Configuração de expediente das unidades e períodos/capacidade dos médicos.
- Agendamentos já existentes, histórico e cancelamento.
- Fluxo de check-in, fila, chamada e finalização da recepção.
- Painéis de médicos, enfermagem, administração e demais profissionais.
- Dados existentes: nenhuma limpeza, recriação de banco ou troca de conexão.

## Experiência proposta para o cidadão

1. Na entrada, o cidadão escolhe o que precisa: consulta/avaliação, vacinação ou orientação sobre serviços.
2. Para uma solicitação, escolhe uma unidade ativa (mantendo a unidade preferida quando já configurada) e descreve brevemente a necessidade, sem inserir diagnóstico ou dados excessivos.
3. O portal confirma que a solicitação foi recebida, mas deixa explícito que ainda não é um agendamento.
4. Em “Minhas solicitações”, o cidadão acompanha o estado e a orientação da unidade.
5. Se a unidade confirmar um atendimento com data/período, a equipe registra ou associa o agendamento pelo fluxo operacional existente. A solicitação e o agendamento permanecem conceitos distintos.
6. O caminho atual de consulta de períodos/agendamento não será removido nesta etapa; ficará como opção complementar enquanto o novo fluxo é testado.

## Escopo funcional a implementar no ambiente de testes

### Paciente
- Reorganizar a chamada principal da página inicial para “Preciso de atendimento”.
- Mostrar categorias de serviço com linguagem simples.
- Criar envio e acompanhamento de solicitações vinculadas ao paciente e à unidade.
- Preservar “Meus agendamentos”, histórico, perfil, vacinas e autenticação.
- Impedir acesso a solicitações de outros pacientes.

### Recepção
- Acrescentar uma lista separada de solicitações recebidas para a unidade vinculada ao profissional.
- Permitir triagem e atualização de estado com registro do profissional responsável.
- Não misturar solicitações não confirmadas com a fila presencial de pacientes que já têm agendamento.
- Não gerar check-in, senha ou agendamento automaticamente ao receber uma solicitação.
- Manter a fila e os agendamentos atuais intactos.

### Dados e segurança
- Introduzir entidade própria para solicitações; não reutilizar Appointment para representar um pedido ainda não confirmado.
- Vincular cada solicitação ao paciente, à unidade e ao profissional que a tratar (quando aplicável).
- Validar no servidor o vínculo do profissional com a unidade em todas as operações.
- Aplicar limites de tamanho, validação de categoria e proteção contra conteúdo excessivo.
- Mascarar CPF e Cartão SUS nas listas operacionais; não expor dados pessoais além do necessário.
- Auditar criação e alterações de estado.
- Não fazer migração em produção. A primeira migração será aplicada somente ao banco de testes após revisão do schema e do SQL.

## Estados iniciais propostos

- RECEIVED — recebida pela unidade.
- IN_REVIEW — em análise pela equipe.
- AWAITING_PATIENT — a unidade precisa de informação/contato do cidadão.
- REFERRED — orientado/encaminhado para um próximo passo.
- RESOLVED — solicitação tratada.
- CLOSED — encerrada sem ação adicional, com justificativa.

Uma solicitação em qualquer estado não equivale a consulta confirmada. O estado e a mensagem de orientação devem ser apresentados claramente ao paciente.

## Critérios de aceite

- O paciente consegue enviar uma solicitação e vê-la em sua conta.
- Outro paciente não consegue consultar, alterar ou cancelar essa solicitação.
- A recepção só visualiza solicitações da unidade à qual está vinculada.
- A recepção consegue atualizar o estado e deixar uma orientação ao cidadão.
- A solicitação não cria Appointment, check-in ou senha de fila por conta própria.
- Agendamentos antigos, cancelamentos, histórico e fila presencial continuam funcionando.
- O portal funciona em celular e desktop sem rolagem horizontal.
- Os testes usam dados fictícios; nenhum dado real de paciente é usado em validação.
- A versão oficial e seu banco permanecem inalterados até aprovação expressa do usuário.

## Sequência de entrega

1. Revisar os pontos de entrada atuais e o schema (concluído nesta análise).
2. Implementar a entidade/API e testes automatizados da solicitação.
3. Implementar a nova entrada e a área “Minhas solicitações” do paciente.
4. Integrar a triagem na recepção sem alterar a fila existente.
5. Fazer revisão de segurança, responsividade e regressão no ambiente de testes.
6. Entregar o link de preview para validação do usuário.
7. Só depois de aprovação explícita, planejar a publicação oficial e a migração de produção.

## Decisões deliberadamente adiadas

- Prazos/SLA de resposta: dependem de regras reais da Secretaria/unidade.
- Priorização clínica automática: fora de escopo; o sistema não fará triagem médica nem diagnóstico.
- Notificações por SMS/WhatsApp/e-mail: fase posterior, após definir canais e consentimentos.
- Substituição total do agendamento: não será feita nesta etapa.
