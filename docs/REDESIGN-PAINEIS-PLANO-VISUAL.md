# Plano visual — painéis internos do Saúde Perto

## Princípios não negociáveis

- Não redesenhar nem alterar o painel em que o paciente faz solicitações.
- Não alterar regras de negócio, contratos de API, banco, autenticação ou autorização para obter um efeito visual.
- Não criar dados demonstrativos, notificações falsas, pesquisa sem fonte de dados ou botões sem ação.
- Manter IDs/eventos existentes sempre que possível. Quando um ID duplicado for corrigido, atualizar todos os consumidores e documentar.
- Toda opção de menu deve apontar para uma função/área existente e continuar sujeita à autorização do backend.
- Não conceder ao administrador acesso automático a prontuários ou dados clínicos.
- Manter uma única experiência de Toast/status já existente.

## Composição compartilhada

### Cabeçalho
- Marca Saúde Perto.
- Identificação do profissional conectado e função.
- Ação de logout existente.
- Pesquisa e notificações só serão exibidas quando houver endpoint/dados e escopo de permissão confirmados. Não renderizar contadores fictícios nem criar uma pesquisa global que exponha pacientes.
- O cabeçalho não deve duplicar o controle de sessão.

### Navegação lateral
- Menu lateral recolhível no desktop e adaptado a gaveta móvel.
- Marca e identidade do funcionário.
- Itens específicos por papel, apenas para módulos existentes e permitidos.
- Ícones Lucide consistentes, sem emojis ou símbolos Unicode usados como ícones.
- Navegação por links/âncoras para as seções atuais; não criar ações paralelas.
- Fechar gaveta após navegação em telas pequenas; respeitar foco, teclado e atributos ARIA.

### Área principal
- Saudação com o primeiro nome, já disponível em `currentUser.name`.
- Função e unidade somente quando a fonte de dados retornar unidade vinculada/selecionada de forma confiável.
- Cards discretos apenas quando puderem ser preenchidos com dados atuais da API ou estado real carregado.
- Prioridade para listas, formulários e tarefas já existentes; não substituir formulários funcionais por cards estáticos.
- Layout fluido: duas/ três colunas conforme largura; uma coluna em celular; sem overflow horizontal.

## Menus por função

### ADMIN
Manter os nove destinos atuais e suas funções:
- Visão geral
- Unidades de saúde
- Profissionais
- Farmácias municipais
- Estoque e transferências
- Períodos dos médicos
- Agendamentos
- Vacinação e campanhas
- Segurança e 2FA

A visão geral poderá evoluir para cards reais usando os conjuntos já carregados (profissionais, unidades, médicos, agendamentos) somente após validar contagem, filtros e escopo. Nenhum prontuário ou dado clínico individual entra nesse resumo.

### RECEPTIONIST
Navegação para:
- Localizar cidadão (campo de busca já existente).
- Registrar chegada presencial.
- Fila presencial.
- Agendamentos do dia.
- Solicitações recebidas.

Os itens devem rolar até as seções/controles existentes. A busca permanece municipal conforme regra aprovada, com unidade de referência visível e operações limitadas ao vínculo/permissão da recepção. Não criar acesso a prontuário.

### DOCTOR
Navegação para:
- Agenda de atendimentos.

A tela atual não oferece prontuário, diagnóstico ou prescrição completos. Não criar atalhos com esses nomes nem indicadores clínicos sem funcionalidade real. A agenda continua limitada aos atendimentos vinculados ao usuário.

### NURSE
Navegação para:
- Triagem de enfermagem.
- Vacinação e campanhas.

A seção de vacinação deve ficar acessível sem tornar visíveis os demais módulos administrativos. O backend já restringe as rotas de vacina/campanha a NURSE e ADMIN.

### PHARMACIST
Navegação para:
- Operações farmacêuticas.

A seleção do estabelecimento e as permissões específicas por farmácia continuam obrigatórias. Não criar atalhos que contornem a seleção ou a autorização.

### COORDINATOR
O perfil atual tem uma área genérica, sem conjunto de operações de coordenação claramente identificado. Manter uma área simples e não inventar links/indicadores até mapear as funções reais concedidas ao perfil.

## Fontes de dados e indicadores

| Painel | Dados que podem ser considerados | Condição |
|---|---|---|
| Administrador | Contagens de profissionais, unidades, médicos e agendamentos | Usar apenas respostas já carregadas por APIs administrativas autorizadas |
| Recepção | Agendamentos, solicitações e fila por serviço | Usar os resultados já carregados para a unidade selecionada |
| Médico | Atendimentos da agenda | Usar apenas agenda vinculada ao médico |
| Enfermagem | Fila de triagem e campanhas/vacinas | Usar dados das rotas próprias de enfermagem |
| Farmácia | Estoque, lotes, reservas e movimentos | Somente após selecionar farmácia e validar permissões |
| Coordenador | Ainda não definido | Não exibir métricas até mapear fonte e autorização |

Não há no HTML/JS/API auditados uma central unificada de notificações ou uma pesquisa global para todos os papéis. Esses recursos não serão simulados; precisam de fonte de dados, endpoint, política de acesso e comportamento de leitura/atualização antes de entrar no cabeçalho.

## Direção visual e responsividade

- Reutilizar tokens existentes: `--ink: #183b4e`, `--teal: #087f8c`, `--green: #16845b`, `--muted: #607782`, `--line: #dce8e8`, `--surface: #ffffff`, `--surface-soft: #f5faf9`.
- Sidebar em verde-petróleo escuro, com contraste AA para texto/ícones; conteúdo em fundo claro.
- Cards brancos, borda discreta, sombra leve já coerente com o projeto; sem degradês.
- Tipografia atualizada e hierarquia clara, sem reduzir textos essenciais.
- Alvos de toque adequados, foco visível, labels associadas, navegação por teclado e mensagens com `aria-live`.
- No celular, sidebar em gaveta com backdrop e botão de menu acessível; conteúdo em uma coluna e sem rolagem horizontal.
- Novas regras CSS serão colocadas em arquivo específico do painel interno ou sob uma raiz exclusiva de staff, sem alterar estilos do portal público.

## Ordem de implementação

1. Consolidar os defeitos preexistentes identificados e validar correções em QA.
2. Criar o shell responsivo compartilhado para funcionários sem alterar a área do paciente.
3. Aplicar navegação por função com destinos existentes.
4. Modernizar o cabeçalho e os blocos de conteúdo mantendo o logout e identidade atuais.
5. Modernizar painéis individuais, um por vez, começando por recepção e enfermagem (maior densidade operacional), depois médico, farmácia e administrador.
6. Adicionar indicadores reais apenas após mapear as fontes de dados.
7. Revisar cada diff e comparar IDs, eventos, chamadas API e permissões.
8. Executar CI, preview e testes autenticados por função; não declarar testes manuais sem execução.

## Referência visual

A imagem da terceira proposta aprovada anteriormente não está disponível neste contexto. Este plano segue as instruções textuais e a paleta existente; detalhes específicos de composição deverão ser conferidos quando a imagem for reenviada. Isso não impede iniciar o shell com os requisitos já definidos.
