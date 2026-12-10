# Auditoria e plano de redesign dos painéis internos

## Objetivo e limites

Modernizar visualmente os painéis internos do Saúde Perto, preservando os fluxos, contratos de API, identificadores DOM, eventos, validações, permissões e dados existentes.

**Fora do escopo:** o painel público em que o paciente realiza solicitações. Não alterar sua interface nem seus fluxos neste redesign.

**Ambiente:** trabalho isolado na branch `feature/redesign-paineis-internos-qa`, derivada de `feature/modulo-farmaceutico-arquitetura`. Não publicar em produção, não alterar banco de produção, não executar migrações em produção e não conceder permissões por causa do redesign.

## Arquitetura atual observada

Arquivos centrais:
- `public/staff.html`: estrutura HTML dos painéis, navegação administrativa, formulários e áreas por função.
- `public/staff.js`: lógica de interface, carregamento de dados, eventos e chamadas de API. Arquivo extenso; alterações devem ser incrementais e preservar os contratos.
- `public/styles.css`: estilos compartilhados com outras páginas públicas. Novos estilos dos painéis devem ser escopados para não alterar o portal do paciente.
- `backend/src/server.js`: autenticação, rotas e verificações de autorização.
- `backend/prisma/schema.prisma`: modelos e relações de dados.

## Inventário funcional encontrado na interface

### Administrador
Menu administrativo identificado:
- Visão geral
- Unidades de saúde
- Profissionais
- Farmácias municipais
- Estoque e transferências
- Períodos dos médicos
- Agendamentos
- Vacinação e campanhas
- Segurança e 2FA

A visão geral atual é uma mensagem de boas-vindas, não um dashboard com indicadores reais. Não criar números demonstrativos. Só adicionar indicadores após localizar fonte de dados e endpoint apropriados.

### Recepção
Elementos identificados:
- Pesquisa municipal de cidadãos por nome, CPF ou Cartão SUS.
- Exibição da unidade de referência e seleção da unidade de atendimento.
- Cadastro administrativo de cidadão quando não localizado.
- Registro de chegada presencial.
- Filas presenciais separadas por consulta, vacinação e outros serviços.
- Agendamentos do dia.
- Solicitações recebidas.
- Fila de atendimento e atualização.

A ficha administrativa não deve ser transformada em prontuário clínico. Preservar o fluxo presencial separado das solicitações digitais.

### Médico
A interface atual contém a agenda de atendimentos e texto indicando que são exibidos atendimentos vinculados ao usuário. A auditoria identificou uma rota de consulta de pacientes de equipe, mas o código atual de `staff.js` não demonstrou consumo dessa rota. Não presumir que prontuário, diagnóstico ou prescrição estejam implementados. Não criar atalhos que aparentem oferecer essas funções.

### Enfermagem
Elementos identificados:
- Seleção de unidade.
- Atualização e consulta da fila de triagem.
- Registro de triagem, sintomas/observações e sinais vitais.
- Finalização/retorno da triagem ao fluxo da recepção.
- Funcionalidades relacionadas a vacinação e campanhas, conforme áreas existentes.

### Farmácia
Há área de operações farmacêuticas e módulos específicos de estoque, inventário, lotes, transferências, reservas, dispensação e pedidos. O acesso é condicionado a permissões por estabelecimento e MFA; não substituir essa autorização por ocultação visual de itens.

### Coordenador
O perfil existe no domínio de funções, mas a auditoria inicial não localizou um painel funcional claramente separado. Antes de desenhar uma área própria, mapear as permissões e operações realmente disponíveis para esse perfil.

## Modelos de dados clínicos/operacionais identificados

O schema contém, entre outros:
- `PatientRecord`: cadastro administrativo do cidadão.
- `InPersonEncounter`: episódio presencial.
- `TriageRecord`: registros versionados de triagem.
- `EncounterEvent`: eventos do episódio.
- `PatientReview`: avaliação vinculada a episódio.

Na inspeção inicial não foram localizados modelos explicitamente denominados prontuário médico, diagnóstico ou prescrição. A existência dos modelos acima não equivale a um prontuário clínico completo.

## Segurança a preservar e revalidar

- Sessão/autenticação e encerramento de sessão existentes.
- MFA para os perfis profissionais conforme política atual.
- RBAC e verificações de autorização no backend.
- Vínculo de funcionário à unidade e permissões por estabelecimento farmacêutico.
- Isolamento dos dados de pacientes.
- Acesso clínico mínimo necessário; não conceder acesso clínico irrestrito ao administrador.
- CPF e Cartão SUS mascarados nas telas/listagens gerais.
- Auditoria de operações sensíveis.
- Não expor informações clínicas em pesquisa global, logs ou notificações.

A auditoria de código não substitui testes autenticados por perfil. As permissões precisam ser verificadas em rotas e respostas, não apenas nos menus.

## Direção visual acordada

- Reutilizar a identidade visual já presente: verde-petróleo escuro, turquesa, fundo claro e tipografia legível.
- Não usar degradês nem paletas arbitrárias.
- Ícones consistentes de biblioteca, sem emojis ou glifos Unicode como ícones de navegação.
- Menu lateral responsivo, recolhível, com identificação do funcionário e navegação conforme permissões.
- Cabeçalho claro com pesquisa somente quando autorizada, notificações existentes e perfil.
- Área de conteúdo organizada por função, com tarefas prioritárias e indicadores somente quando houver dados reais.
- Mobile-first, sem rolagem horizontal, navegação por teclado, foco visível, rótulos e contraste acessíveis.
- Evitar sistemas de notificação duplicados; preservar o mecanismo de Toast/status já existente.
- A imagem de referência aprovada anteriormente não está disponível nesta sessão para inspeção; solicitar reenvio antes de reproduzir detalhes específicos da composição.

## Estratégia de implementação

1. Fechar inventário de IDs, formulários, botões, eventos, seletores e chamadas API antes de mexer nos arquivos.
2. Identificar a navegação real e as permissões por função.
3. Criar componentes/estilos compartilhados com escopo restrito aos painéis internos.
4. Modernizar primeiro a estrutura sem alterar os fluxos de dados.
5. Adaptar conteúdo de cada função sem inventar indicadores ou módulos.
6. Fazer alterações incrementais e revisar o diff após cada etapa.
7. Executar testes automatizados e testes de navegador/API em QA.
8. Comparar a lista de IDs/eventos/endpoints antes e depois para detectar regressões.
9. Só preparar release após revisão e aprovação explícita. Nenhum deploy oficial é autorizado por este documento.

## Checklist obrigatório de regressão

- [ ] Login e MFA por perfil.
- [ ] Logout e expiração/encerramento de sessão.
- [ ] Redirecionamento para painel correto.
- [ ] Menus e rotas protegidas por autorização real no backend.
- [ ] Vínculo de unidade e permissões específicas.
- [ ] Formulários, validações e submissões.
- [ ] Busca de cidadão e mascaramento de CPF/CNS.
- [ ] Recepção: cadastro, chegada, filas, agendamentos e solicitações.
- [ ] Médico: agenda e dados vinculados/autorizados.
- [ ] Enfermagem: fila, triagem, sinais vitais e retorno à recepção.
- [ ] Farmácia: permissões, estoque, inventário, transferências e dispensação.
- [ ] Administração: unidades, profissionais, agenda, vacinação e segurança.
- [ ] Notificações sem Toast concorrente.
- [ ] Sem erros no console ou nas requisições.
- [ ] Responsividade em desktop, tablet e celular.
- [ ] Acessibilidade por teclado, foco, rótulos e contraste.
- [ ] Confirmar que o portal do paciente permanece inalterado.

## Situação desta auditoria

- Auditoria estática dos arquivos centrais e do schema realizada.
- Inventário funcional inicial registrado.
- Na auditoria inicial, nenhum arquivo de aplicação foi alterado.
- A auditoria inicial foi estática; não houve teste de navegador naquela etapa.
- O inventário técnico e o plano visual foram registrados em documentos separados nesta branch.


## Atualização após auditoria técnica — correções de preservação em QA

Na branch exclusiva de QA foram corrigidos dois defeitos preexistentes identificados durante a auditoria:

1. **IDs duplicados no vínculo de unidade:** os selects dos formulários de vínculo de funcionário e de médico compartilhavam `assignment-unit`. Foram separados em `assignment-staff-unit` e `assignment-doctor-unit`, e os cinco consumidores correspondentes no JavaScript foram atualizados para apontar para o campo correto. O restante dos IDs foi preservado.
2. **Vacinação da enfermagem dentro de contêiner oculto:** a tela de vacinação estava aninhada em `admin-area`, mas a inicialização de NURSE só liberava a área de triagem e a seção filha, sem liberar o contêiner ancestral. Agora, no contexto NURSE, a view de vacinação é movida para dentro de `nurse-area` em tempo de execução. A área administrativa permanece oculta; somente a seção de vacinação fica disponível junto ao painel de enfermagem. As rotas de vacina/campanha já possuem autorização backend para NURSE e ADMIN; nenhuma autorização foi ampliada.

### Verificações realizadas após as correções

- HTML: 218 ocorrências de IDs e 218 IDs únicos; nenhuma colisão na inspeção estática.
- JavaScript: nenhuma referência restante a `#assignment-unit`; três consumidores apontam ao select de vínculo de funcionário e dois ao select de vínculo médico.
- A inicialização de NURSE libera somente a view de vacinação dentro da área administrativa e mantém as demais views ocultas.
- GitHub Actions CI no commit `75a1734fca28dfea15946fa46d0cbe6ec68362a7`: instalação, validação Prisma, geração do Prisma Client, verificações de sintaxe backend/frontend e testes automatizados concluídos com sucesso.
- O deploy de preview associado ao mesmo commit estava em BUILDING na última consulta. Não declarar preview pronto até confirmar estado READY.
- Não foram realizados testes autenticados no navegador; a interação real dos formulários, navegação, 2FA e permissões por perfil ainda precisa ser validada manualmente em QA.

Essas correções não alteraram schema, migrações, banco de dados, contas, dados, permissões ou ambiente oficial.


## Atualização — primeiro shell visual implementado em QA

Foi iniciada a implementação visual, sem alterar backend ou banco:

- Criado `public/staff-dashboard.css`, carregado somente por `staff.html` e com seletores escopados ao portal interno.
- Adicionado `staff-workspace` e menu lateral dinâmico para médico, enfermeiro, recepcionista, farmacêutico e coordenador.
- Menu de cada perfil aponta para IDs/seções já existentes; nenhum endpoint novo ou permissão nova foi criado.
- Menu móvel com botão, gaveta, backdrop, fechamento por Escape e atualização de `aria-expanded`.
- Identificação e logout existentes foram reaproveitados no menu lateral dos perfis não administrativos; a função de logout não foi substituída.
- Navegação administrativa existente foi mantida e seus símbolos Unicode foram substituídos por SVGs de traço consistente.
- Botões primários do painel interno usam cor sólida, sem degradê; o CSS novo não é carregado pelo portal público.
- Pesquisa global e central de notificações não foram simuladas: a auditoria não identificou endpoints/dados unificados para esses recursos. A busca municipal já existente da recepção permanece no fluxo atual.

### Verificações automatizadas do shell

- HTML atual: 227 ocorrências de IDs, 227 IDs únicos.
- Os nove destinos de navegação por função encontrados no JavaScript correspondem a IDs existentes no HTML.
- Teste de isolamento confirma que `staff-dashboard.css` é carregado em `staff.html` e não no `index.html` público.
- Testes verificam os IDs separados dos formulários de vínculo e a movimentação da view de vacinação para o painel de enfermagem.
- GitHub Actions no commit `70dbb29dd890035fb292f16c9daaec27b570d6bc`, execução `48581583576`: sucesso. Validação do Prisma, geração do client, sintaxe backend/frontend e testes automatizados concluídos; os logs reportaram 49 testes aprovados e nenhum falho.
- Ainda não foram executados testes visuais/autenticados em navegador nem auditoria automatizada WCAG. Não declarar esses itens concluídos.

### Estado atual e limites

- Branch: `feature/redesign-paineis-internos-qa`.
- O preview da branch está disponível em builds READY; a etapa administrativa abaixo registra o endereço mais recente validado.
- Não foram alterados `index.html`, `app.js`, endpoints, contratos, schema Prisma, migrações, dados, contas, permissões ou banco.
- Nenhum deploy oficial ou merge foi realizado.
- Próxima etapa: revisar a renderização do shell no preview, ajustar o layout do painel administrativo para a mesma linguagem visual e depois modernizar os blocos específicos por função, sempre com comparação de regressão.


## Atualização — painel administrativo modernizado em QA

### Alterações entregues

- Menu administrativo existente recebeu a mesma linguagem visual do shell: sidebar verde-petróleo, navegação por grupos, SVGs de traço e estados ativos mais claros.
- Perfil do administrador e ação de logout ficam no rodapé da sidebar; quando o cartão de perfil está montado, a faixa superior duplicada de identidade/logout é ocultada. O fluxo de logout original é chamado pelo botão do cartão.
- Visão geral deixou de ser apenas um texto de boas-vindas e passou a exibir quatro indicadores:
  - profissionais ativos, calculados de `adminStaff`;
  - unidades ativas, calculadas de `adminUnits`;
  - médicos ativos, calculados de `adminDoctors`;
  - agendamentos listados, contados no resultado já renderizado de `#admin-appointments`.
- Os números são preenchidos somente depois das chamadas de dados já existentes; não há valores de demonstração, chamadas API novas ou acesso clínico novo.
- Quatro atalhos levam às seções existentes de unidades, profissionais, agendamentos e segurança.
- O botão de menu móvel usa SVG consistente; nenhum caractere Unicode decorativo é usado como ícone nesses menus.
- CSS segue isolado em `staff-dashboard.css`, sem inclusão no portal do cidadão.

### Verificações da etapa

- HTML: 235 IDs únicos, sem duplicidades.
- Os nove destinos de menu por função correspondem a IDs existentes no HTML.
- Os quatro indicadores administrativos possuem elementos próprios e são preenchidos a partir de coleções/resultado já carregados.
- Os quatro atalhos usam `showAdminView` e os destinos existentes.
- `staff.html`, `staff-dashboard.css` e `staff.js` responderam HTTP 200 no preview Vercel.
- GitHub Actions no commit `1952f541bb5d6402d84c2b5339d8fcebce31f634`, execução `48584206552`: sucesso. Validação Prisma, geração do cliente, sintaxe backend/frontend e 52 testes automatizados aprovados; 0 falhas.
- Preview Vercel READY para o commit `1952f541bb5d6402d84c2b5339d8fcebce31f634`: `https://plataforma-de-saude-c0hvganwt-sistema-de-chamada.vercel.app`.
- A inspeção HTTP confirma os arquivos servidos, mas não substitui teste de navegador autenticado. Ainda faltam teste visual real em desktop/celular, teste de cada perfil e validação de acessibilidade.

### Próxima etapa

1. Modernizar a área de recepção, mantendo busca municipal, registro presencial, fila, agenda e solicitações exatamente ligados aos seus handlers atuais.
2. Depois, revisar enfermagem (triagem e vacinação), médico e farmácia.
3. Validar visualmente e com contas QA por perfil antes de qualquer integração à versão oficial.

Nenhuma alteração foi feita no portal público, banco de dados, contas, permissões, APIs, contratos, schema, migrações ou produção.


## Atualização — painel da recepção reorganizado em QA

### Organização visual
- Barra superior do espaço de recepção reúne contexto/unidade de atendimento e atualização.
- Área principal reúne pesquisa municipal de cidadãos, cadastro administrativo, registro de chegada e filas presenciais.
- Coluna complementar separa agendamentos do dia, solicitações recebidas e quadro geral da fila.
- Em telas estreitas, o layout usa uma coluna; o painel permanece dentro do escopo de estilos do portal interno.

### Preservação verificada
- Os 16 IDs essenciais da recepção continuam presentes.
- O HTML tem 235 IDs e todos são únicos.
- As seis chamadas de API de recepção continuam presentes em `staff.js`.
- A regra `[hidden]` da dashboard foi preservada no CSS para que o layout em grid não revele painel oculto.
- Os arquivos `staff.html`, `staff-dashboard.css` e `staff.js` responderam HTTP 200 no preview.
- Nenhuma rota, contrato, schema, migração, permissão, conta ou dado foi alterado.

### CI
- Execução original `48584778246` (commit `a08f215a021cba9edbc46f103f6655776f22d2c8`) terminou inicialmente com falha.
- Após reexecução do job com falha, a mesma execução concluiu com sucesso. Instalação, validação/generação Prisma, sintaxe backend/frontend e etapa de testes automatizados foram concluídas sem falha.
- A etapa de testes automatizados terminou com sucesso. O job não forneceu log detalhado acessível nesta consulta; por isso, o número exato de testes desta execução não foi confirmado.

### Pendências de validação
- Ainda falta testar a recepção com login autenticado em navegador, incluindo busca, cadastro, chegada, fila, agendamentos e solicitações.
- A confirmação HTTP dos arquivos não substitui teste de interface real em desktop e celular.
- Nenhuma publicação em produção foi feita.

## Auditoria da enfermagem — antes da modernização visual

### Fluxos existentes identificados
- Seleção de unidade vinculada e atualização da fila.
- Lista de atendimentos nos estados `TRIAGE_PENDING` e `TRIAGE_IN_PROGRESS`, limitada a 100 registros e ordenada pela chegada.
- Exibição de nome, data de nascimento e identificadores mascarados (últimos quatro dígitos de CPF/CNS), motivo e dados da triagem anterior.
- Ação para iniciar triagem.
- Formulário de triagem com sintomas, observações, pressão arterial, temperatura, peso e altura.
- Conclusão da triagem cria registro versionado e devolve o episódio à recepção.
- Área de vacinação e campanhas já existente, com cadastro/edição de vacinas, cadastro/edição/reutilização de campanhas e listagem. Não criar um fluxo clínico de vacinação/registro de dose sem endpoint e requisito implementados.

### APIs e autorização observadas
- `GET /api/nurse/units`: NURSE recebe unidades ativas às quais está vinculado; ADMIN recebe unidades ativas.
- `GET /api/nurse/encounters`, `POST /api/nurse/encounters/:id/start` e `POST /api/nurse/encounters/:id/triage`: exigem papel NURSE ou ADMIN e verificam acesso à unidade do episódio.
- A gravação de triagem valida faixas de sinais vitais, exige ao menos um relato/observação/sinal, valida pressão sistólica/diastólica em conjunto e cria versão sequencial dentro de transação.
- Vacinas e campanhas usam endpoints existentes que permitem NURSE e ADMIN. Nenhuma permissão nova será criada no redesign.
- O painel de enfermagem reaproveita o contêiner de vacinação originalmente situado na área administrativa, movendo-o para a área de enfermagem em runtime; essa dependência precisa continuar coberta pelos testes.

### Cuidados de implementação
- Manter triagem e vacinação/campanhas como áreas distintas e identificáveis, sem esconder controles existentes.
- Não adicionar indicadores sem fonte real, diagnóstico automático, prontuário ou registro de aplicação de dose inexistentes.
- Não ampliar o acesso a unidades nem alterar validações/transações do backend.
- Manter os IDs e os handlers de triagem, vacina e campanha.
- Testar especificamente que o perfil NURSE só carrega unidades vinculadas e que os endpoints recusam unidade não autorizada.

### Estado da auditoria
- Inspeção estática de HTML, JavaScript e rotas backend concluída.
- Não houve teste autenticado de navegador da enfermagem nesta etapa.
- A modernização visual da enfermagem ainda não foi aplicada; o próximo passo é implementar apenas a organização visual escopada e depois rodar a regressão.


### Atualização — organização visual da enfermagem implementada em QA

- A área de triagem foi mantida como bloco principal, com seleção da unidade, atualização e fila no mesmo cartão.
- A área de vacinação/campanhas existente foi mantida separada da triagem, com organização em duas colunas em telas maiores e uma coluna em telas estreitas.
- Os estilos novos estão escopados em `.staff-portal`; não alteram o portal do cidadão.
- Nenhum formulário, ID, endpoint, campo de triagem, validação, regra de autorização ou fluxo de gravação foi substituído.
- A estrutura visual reaproveita o contêiner de vacinação existente movido para dentro de `nurse-area` no runtime.

### Verificações desta etapa
- Teste estático adicional cobre a presença da triagem, dos formulários existentes de vacina/campanha, dos estilos responsivos e dos dois fluxos de API da triagem.
- GitHub Actions execução `48585830215`, commit `48d5dcb14a6e0de5e7b59c6fdad3f85afc0adf4c`: sucesso. Instalação, validação e geração Prisma, sintaxe backend/frontend e testes automatizados concluídos sem falha.
- Deploy de preview Vercel READY para o mesmo commit: `https://plataforma-de-saude-g4o2ozzoi-sistema-de-chamada.vercel.app`.
- Os recursos `/staff.html`, `/staff-dashboard.css` e `/staff.js` responderam HTTP 200 no preview. Foram confirmados os IDs de triagem/vacinação, seletores CSS responsivos e presença das rotas de enfermagem nos arquivos servidos.
- A confirmação HTTP não demonstra a experiência após login; ainda faltam testes autenticados com conta NURSE em desktop e celular, incluindo unidade vinculada, início da triagem, validação dos sinais, conclusão, retorno à recepção e operações de vacina/campanha.
- Nenhuma alteração de backend, banco, schema, migração, conta, permissão ou produção foi realizada nesta etapa.


## Atualização — painel médico modernizado em QA

### Auditoria do fluxo atual
- A tela médica contém a agenda de atendimentos vinculados ao usuário e lista nome do paciente, data/hora, especialidade, unidade, CPF/CNS mascarados, telefone e situação do agendamento.
- O frontend usa a rota existente `GET /api/appointments`.
- O backend restringe o resultado do perfil DOCTOR a `doctorId = req.user.id`; ADMIN e PATIENT têm comportamentos próprios na mesma rota.
- A resposta para DOCTOR contém identificadores mascarados por `cpfMask` e `susMask`.
- Não há, no painel médico atual, formulário de consulta clínica, diagnóstico, prescrição ou prontuário. A auditoria do schema também não encontrou modelos clínicos completos para essas funções. Não foram adicionados elementos que prometam essas operações.

### Alterações visuais
- A área existente recebeu a classe de escopo `doctor-dashboard`.
- A agenda foi organizada em cartões responsivos, com hierarquia visual para paciente e dados de atendimento.
- Em telas estreitas, os cartões passam a uma única coluna.
- O HTML mantém `doctor-area` e `doctor-appointments`; o carregamento continua usando `loadDoctorAppointments()` e a mesma rota.

### Verificações
- Teste estático adicional confirma a classe do painel, o container original, a chamada existente à API e a ausência de novos IDs de prontuário/prescrição.
- GitHub Actions execução `48586199565`, commit `39ba15e323540c10681061e92e00a5e6d75c3270`: sucesso. Instalação, validação e geração Prisma, sintaxe backend/frontend e testes automatizados concluídos sem falha.
- Preview Vercel READY: `https://plataforma-de-saude-l0amt39tj-sistema-de-chamada.vercel.app`.
- `staff.html`, `staff-dashboard.css` e `staff.js` responderam HTTP 200 e serviram os elementos/estilos/handlers médicos esperados.
- Ainda faltam testes autenticados com conta DOCTOR, confirmação da filtragem de agenda em execução, teste visual desktop/celular e avaliação de acessibilidade.
- Nenhum endpoint, contrato, modelo, banco, permissão, conta ou ambiente oficial foi alterado.


## Auditoria e organização visual — farmácia e coordenação

### Farmácia
- O perfil PHARMACIST monta dinamicamente a área `professional-pharmacy-ops` por meio de `mountPharmacyOperations`.
- O seletor de estabelecimentos usa `GET /api/pharmacy/locations`, que exige papel PHARMACIST ou RECEPTIONIST, MFA ativo e permissões válidas por farmácia; para o perfil farmacêutico, a consulta retorna somente estabelecimentos ativos/habilitados com permissões vigentes do usuário.
- O módulo existente contempla saldo, lotes, movimentações, recebimento, regras locais, pedidos de cidadãos, busca de paciente, reservas/dispensação, inventário e transferências, conforme permissões atribuídas.
- O frontend calcula visibilidade/ativação das ações com as permissões retornadas por estabelecimento; as rotas backend também verificam autorização e MFA. O redesign não substitui essas verificações.
- A organização visual foi aplicada somente por CSS escopado em `.staff-portal #professional-pharmacy-ops`, com melhor separação dos controles da farmácia, indicadores de saldo e seções de operações; em celular, os blocos passam a uma coluna.
- Nenhum ID dinâmico, handler, endpoint, permissão, regra de estoque, fluxo de reserva, dispensação, inventário ou transferência foi intencionalmente alterado.
- Ainda falta executar testes autenticados com perfis que tenham permissões diferentes, verificando que as ações permitidas e negadas correspondem às regras do backend.

### Coordenação
- O perfil COORDINATOR existe no domínio e recebe apenas uma área genérica com título “Coordenação da unidade” e descrição de acesso limitado.
- A navegação atual aponta para essa área genérica, mas a inspeção do backend não localizou rotas específicas autorizadas para COORDINATOR nem operações dedicadas para esse perfil.
- Não serão inventados indicadores, aprovações, relatórios ou poderes administrativos. Para implementar um painel funcional de coordenação, é necessário definir quais tarefas o coordenador municipal/unidade deve executar e quais dados pode consultar; depois disso, a autorização deverá ser projetada no backend antes da interface.


### Atualização — organização visual da farmácia em QA

- Aplicada camada visual escopada à área dinâmica `professional-pharmacy-ops`, sem substituir a montagem ou os handlers existentes.
- O seletor do estabelecimento, indicadores de saldo, lotes, histórico e formulários existentes receberam hierarquia visual e espaçamento responsivo.
- Em telas menores, os indicadores e controles passam a uma coluna.
- O teste estático adicional verifica a preservação do contêiner, da função `mountPharmacyOperations` e da avaliação de permissões no frontend.
- GitHub Actions execução `48586617145`, commit `e99e888297ff976be349c39fc2a598e7058c5644`: sucesso. Instalação, validação/generação Prisma, sintaxe backend/frontend e testes automatizados concluídos sem falha.
- O preview associado especificamente ao commit da camada visual da farmácia ainda não foi confirmado como READY; não considerar essa etapa visual validada no navegador.
- Permanecem pendentes testes autenticados por perfil/permissão e verificação visual da farmácia após um preview com os arquivos mais recentes.
- Nenhuma regra, permissão, rota, banco, conta, estoque, lote ou operação de farmácia foi alterada.
