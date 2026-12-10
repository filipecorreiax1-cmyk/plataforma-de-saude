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
- Nenhum arquivo de aplicação foi alterado nesta etapa.
- Nenhum teste de navegador foi executado nesta auditoria.
- Não houve alteração de dados, permissões, banco ou deploy.
- Próximo passo: inventário técnico automatizável dos IDs, formulários, botões, listeners, chamadas API e rotas protegidas, seguido da definição da estrutura visual sem alterar a lógica.


## Atualização após auditoria técnica — correções de preservação em QA

Na branch exclusiva de QA foram corrigidos dois defeitos preexistentes identificados durante a auditoria:

1. **IDs duplicados no vínculo de unidade:** os selects dos formulários de vínculo de funcionário e de médico compartilhavam `assignment-unit`. Foram separados em `assignment-staff-unit` e `assignment-doctor-unit`, e os cinco consumidores correspondentes no JavaScript foram atualizados para apontar para o campo correto. O restante dos IDs foi preservado.
2. **Vacinação da enfermagem dentro de contêiner oculto:** a tela de vacinação estava aninhada em `admin-area`, mas a inicialização de NURSE só liberava a área de triagem e a seção filha, sem liberar o contêiner ancestral. Agora, no contexto NURSE, a área administrativa é exibida com todas as views administrativas ocultas, exceto a view de vacinação; menu administrativo fica oculto e o título passa a indicar vacinação. As rotas de vacina/campanha já possuem autorização backend para NURSE e ADMIN; nenhuma autorização foi ampliada.

### Verificações realizadas após as correções

- HTML: 218 ocorrências de IDs e 218 IDs únicos; nenhuma colisão na inspeção estática.
- JavaScript: nenhuma referência restante a `#assignment-unit`; três consumidores apontam ao select de vínculo de funcionário e dois ao select de vínculo médico.
- A inicialização de NURSE libera somente a view de vacinação dentro da área administrativa e mantém as demais views ocultas.
- GitHub Actions CI no commit `75a1734fca28dfea15946fa46d0cbe6ec68362a7`: instalação, validação Prisma, geração do Prisma Client, verificações de sintaxe backend/frontend e testes automatizados concluídos com sucesso.
- O deploy de preview associado ao mesmo commit estava em BUILDING na última consulta. Não declarar preview pronto até confirmar estado READY.
- Não foram realizados testes autenticados no navegador; a interação real dos formulários, navegação, 2FA e permissões por perfil ainda precisa ser validada manualmente em QA.

Essas correções não alteraram schema, migrações, banco de dados, contas, dados, permissões ou ambiente oficial.
