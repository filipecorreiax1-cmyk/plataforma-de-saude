# Saúde Perto — Modelo de dados e matriz de permissões da farmácia

Status: desenho técnico para revisão; não é migração executável.
Base: schema Prisma e rotas atuais inspecionados na branch de arquitetura.

## 1. Constatações do código atual

- `Role.PHARMACIST` já existe.
- `HealthUnitStaff` já permite vários vínculos por usuário, um por unidade.
- A rota administrativa `POST /api/admin/units/:id/staff` aceita PHARMACIST e grava vínculo em `HealthUnitStaff`.
- A rota de cadastro `POST /api/admin/staff` hoje só aceita `unitId` para RECEPTIONIST; PHARMACIST não recebe vínculo inicial pelo formulário.
- A remoção de vínculo `DELETE /api/admin/units/:id/staff/:userId` hoje remove o vínculo genérico sem verificar se há designação técnica ou operação farmacêutica em andamento. Antes de generalizar, será necessário proteger designações ativas e preservar históricos.
- O helper `receptionUnitAccess` é específico da recepção e não deve ser usado para autorizar ações farmacêuticas.
- A rota de status do profissional desativa a conta, mas não encerra vínculos nem designações; o módulo deve impedir novas ações e exigir tratamento explícito das designações ativas.
- `Vaccine` e `ImmunizationEvent` guardam `imageData` como texto. O catálogo farmacêutico não deve copiar automaticamente esse padrão: base64 aumenta o tamanho do banco e dificulta cache, validação e controle de acesso.

## 2. Alteração planejada para cadastro e vínculos

No cadastro administrativo de profissionais:
- aceitar `unitIds: string[]` somente quando `role === PHARMACIST`;
- validar todos os IDs, unidades ativas e duplicidades antes de criar usuário;
- criar o usuário e seus vínculos numa única transação;
- manter a regra atual de `unitId` único para RECEPTIONIST;
- rejeitar `unitId` e `unitIds` em combinações incompatíveis, para não criar ambiguidade;
- não conceder RT no cadastro;
- a conta deve continuar bloqueada para o fluxo profissional até configurar 2FA, conforme política atual.

As rotas de vínculo devem validar o papel do usuário. A rota genérica existente não deve permitir que a interface trate qualquer vínculo como autorização farmacêutica: a autorização do módulo depende de papel PHARMACIST, vínculo ativo, unidade habilitada como farmácia e permissão específica.

A retirada de vínculo deve ser recusada se existir designação RT ativa ou operação que exija continuidade. A gestão deverá primeiro encerrar/substituir formalmente a designação. O histórico de dispensações e movimentações não deve ser apagado.

## 3. Entidades propostas e relações

### Medication

Campos:
- id UUID;
- code opcional, único quando fornecido;
- name;
- activeIngredient;
- concentration;
- pharmaceuticalForm;
- presentation;
- unitOfMeasure;
- manufacturer opcional (catálogo não deve multiplicar medicamento por fabricante se a identidade técnica for a mesma; fabricante/lote pode ser detalhe do lote);
- classification;
- requiresPrescription;
- controlledCategory opcional, com enum validado e não texto livre;
- storageInstructions;
- active;
- createdAt, updatedAt, createdById, updatedById.

Índices: code unique quando não nulo; busca normalizada por name e activeIngredient; índices para active e classificação. A política de duplicidade deve usar identidade técnica (princípio ativo + concentração + forma + apresentação), com possibilidade de exceção administrativa auditada.

### MedicationImage

Separar imagem do catálogo permite histórico e substituição:
- id UUID;
- medicationId;
- storageKey (referência a objeto privado, não base64);
- mimeType permitido;
- byteSize;
- width, height;
- altText;
- status ACTIVE/REPLACED/REJECTED;
- uploadedById, createdAt, replacedAt.

Uma imagem ativa por medicamento deve ser garantida por transação/índice parcial na migração SQL, ou regra transacional robusta. Imagem ilustrativa deve ser claramente identificada na interface. O arquivo deve ser inspecionado pelo conteúdo real, não confiar na extensão; rejeitar SVG e HTML; impor limite de bytes e dimensões; remover EXIF quando aplicável.

### PharmacyLocation

- id UUID;
- healthUnitId opcional, relação com HealthUnit;
- code único;
- name;
- type CENTRAL/UNIT/SPECIALIZED;
- municipality;
- address opcional;
- active;
- habilitationStatus e datas de vigência;
- createdAt, updatedAt.

O local central não deve ser artificialmente cadastrado como unidade assistencial. Evitar mais de um local ativo duplicado por unidade sem autorização. Uma unidade pode, se necessário, ter locais de estoque distintos (ex.: dispensário e depósito), com nomes e códigos diferentes.

### PharmacyStaffPermission

Permissões granulares por pessoa e local:
- id;
- userId;
- pharmacyLocationId;
- permission enum: COUNTER_INTAKE, DOCUMENT_VIEW, TECHNICAL_REVIEW, DISPENSE, STOCK_RECEIVE, STOCK_TRANSFER_REQUEST, STOCK_TRANSFER_APPROVE, STOCK_ADJUST_REQUEST, STOCK_ADJUST_APPROVE, INVENTORY_COUNT, REPORT_VIEW, MANAGE_CATALOG, MANAGE_LOCAL_RULES;
- grantedById;
- validFrom, validUntil;
- revokedAt;
- reason;
- createdAt.

O papel PHARMACIST é pré-requisito para permissões técnicas. Permissões de atendente são atribuídas separadamente e não incluem avaliação técnica, autorização ou ato privativo. A matriz deve ser configurada por política municipal, com defaults restritivos. Gestor municipal não recebe permissão clínica por ser gestor.

### PharmacyTechnicalResponsibility

Designação formal de RT:
- id;
- pharmacyLocationId;
- professionalUserId;
- registrationCouncil e registrationNumber (dados profissionais mínimos e com acesso restrito);
- appointmentDocumentKey opcional;
- validFrom, validUntil;
- status ACTIVE/ENDED/REVOKED;
- appointedById;
- endedById, endedAt, endReason;
- createdAt, updatedAt.

Restrições:
- profissional deve ser PHARMACIST, ativo, 2FA habilitado e vinculado ao local durante toda a vigência;
- não permitir duas designações ativas incompatíveis no mesmo local;
- encerramento deve ser explícito e auditado;
- nomeação não concede automaticamente poderes de gestor de estoque nem acesso a outros locais.

### PharmacyMedicationRule

- id;
- medicationId ou category/program code;
- pharmacyLocationId;
- canReceive, canStore, canDispense;
- requiredDocuments JSON tipado/validado ou tabelas de requisitos;
- validFrom, validUntil;
- enabled;
- configuredById, reason, createdAt, updatedAt.

A consulta de disponibilidade deve retornar somente farmácias com regra ativa para o medicamento/programa, local habilitado, condições de armazenamento compatíveis e saldo disponível. Não confiar apenas em `HealthUnit.active`. Os limites `validFrom` e `validUntil` são opcionais: valor nulo significa ausência daquele limite e deve ser tratado da mesma forma no catálogo, reserva, transferência e dispensação.

### MedicationBatch

- id;
- medicationId;
- pharmacyLocationId;
- manufacturer;
- batchNumber;
- manufacturedAt opcional;
- expiresAt;
- receivedAt;
- sourceType e sourceDocumentReference;
- quantityReceived;
- quantityOnHand;
- status AVAILABLE/QUARANTINE/BLOCKED/RECALLED/EXPIRED/DEPLETED;
- createdById, createdAt, updatedAt.

Identidade de lote deve considerar medicamento + local + fabricante + número do lote; lote igual recebido em remessas distintas deve permitir referência documental sem duplicar saldo incorretamente. Validade e quantidade devem ser validadas na entrada. Saldo não pode ficar negativo.

### StockMovement

- id;
- batchId;
- pharmacyLocationId;
- movementType RECEIPT/TRANSFER_OUT/TRANSFER_IN/DISPENSE/LOSS/ADJUSTMENT/RETURN/RESERVATION_RELEASE;
- quantity positiva;
- sourceLocationId/destinationLocationId opcionais;
- referenceType/referenceId;
- reason;
- actorId, approvedById;
- occurredAt, createdAt.

Registros append-only. Aplicar restrição de banco ou camada de escrita que impeça update/delete por rotas comuns. Ajuste corretivo cria novo movimento compensatório. Cada evento deve ser idempotente.

### StockTransfer e StockTransferItem

Cabeçalho:
- id, originLocationId, destinationLocationId;
- status REQUESTED/APPROVED/SEPARATED/IN_TRANSIT/RECEIVED/PARTIALLY_RECEIVED/CANCELLED/DISPUTED;
- requestedById, approvedById, dispatchedById, receivedById;
- requestedAt, approvedAt, dispatchedAt, receivedAt;
- note e discrepancyReason.

Item:
- transferId, batchId de origem, medicationId, quantitySent, quantityReceived;
- lote de destino: preservar rastreabilidade do lote fabricante, sem recriar lote de origem sem conferência;
- divergência e motivo.

Na saída, mover quantidade para estado em trânsito/reservado; no recebimento, creditar o destino após conferência. Divergência não pode ser descartada.

### PharmacyRequest, PharmacyDocument, Dispensation, DispensationItem e MedicationReservation

- PharmacyRequest referencia PatientRecord (onDelete Restrict), nunca duplica CPF/CNS; guarda programa, situação, unidade solicitante, autor e timestamps.
- PharmacyDocument guarda tipo, referência privada de arquivo, MIME, tamanho, validade, situação de conferência, autor e datas; sem URL pública permanente.
- Dispensation referencia PatientRecord, PharmacyLocation, solicitação, avaliador e entregador; status DRAFT/UNDER_REVIEW/PENDING_DOCUMENTS/AUTHORIZED/RESERVED/READY/PARTIALLY_DISPENSED/DISPENSED/CANCELLED/EXPIRED.
- DispensationItem referencia Medication, quantidade prescrita/autorizada/entregue, unidade e estado; permite múltiplos lotes via relação DispensationBatchAllocation.
- MedicationReservation referencia dispensação, local, item e lote, quantidade, estado ACTIVE/RELEASED/CONSUMED/EXPIRED/CANCELLED, expiresAt, renewedAt, renewalReason, actorId e approverId.

A entrega só consome reserva e baixa o estoque quando confirmada. Reserva expirada só é liberada após revalidar que o lote segue apto. Entrega parcial exige autorização e deixa saldo pendente explícito.

## 4. Matriz de permissões proposta

| Ação | Atendente | Farmacêutico vinculado | RT designado | Gestor autorizado | ADMIN |
|---|---|---|---|---|---|
| Buscar cidadão / PatientRecord | Sim | Sim | Sim | Conforme escopo | Não automaticamente |
| Receber documentos | Sim | Sim | Sim | Conforme escopo | Não automaticamente |
| Ver documentos clínico-farmacêuticos | Somente o mínimo necessário | Sim | Sim | Somente se necessário e autorizado | Não automaticamente |
| Conferir receita/documentação tecnicamente | Não | Sim | Sim | Não | Não |
| Autorizar dispensação | Não | Sim, conforme regra e atribuição | Sim | Não | Não |
| Separar medicamento | Conforme designação local | Sim | Sim | Não automaticamente | Não |
| Confirmar entrega | Conforme permissão operacional e validação | Sim | Sim | Não | Não |
| Receber lote | Conforme designação | Sim | Sim | Conforme permissão | Não automaticamente |
| Solicitar transferência | Conforme permissão | Sim | Sim | Sim | Não automaticamente |
| Aprovar transferência | Não | Conforme delegação | Conforme delegação | Sim, conforme escopo | Não automaticamente |
| Contar inventário | Conforme designação | Sim | Sim | Sim | Não automaticamente |
| Solicitar ajuste/perda | Não | Sim | Sim | Sim | Não automaticamente |
| Aprovar ajuste/perda | Não | Conforme segregação e política | Conforme segregação | Sim, conforme política | Não automaticamente |
| Gerenciar catálogo | Não | Não por padrão | Conforme delegação | Sim, conforme delegação | Administração de acesso, sem decisão técnica |
| Consultar indicadores locais | Não | Sim | Sim | Sim | Conforme necessidade administrativa |
| Consultar indicadores municipais | Não | Não por padrão | Não por padrão | Sim | Conforme necessidade administrativa |
| Designar RT | Não | Não | Não | Somente autoridade formalmente delegada | Não automaticamente |

Segregação de funções: sempre que possível, quem solicita ajuste/transferência não aprova a própria operação. Exceções devem ser configuradas com justificativa e trilha de auditoria.

## 5. Verificações de autorização no backend

Criar helpers distintos, sem reaproveitar `receptionUnitAccess`:
- `requirePharmacyRole`: papel permitido e conta ativa.
- `requirePharmacyLocationAccess`: vínculo ativo HealthUnitStaff ou vínculo próprio do PharmacyLocation para estoque central.
- `requirePharmacyPermission`: permissão explícita vigente no local.
- `requireActiveTechnicalResponsibility`: designação RT vigente quando a operação exigir.
- `requireMedicationLocationEligibility`: regra ativa de dispensação/armazenamento para medicamento e programa.

Todas as rotas devem verificar autorização no servidor, inclusive leitura e download de documentos/imagens privadas. IDs enviados pelo cliente não são prova de acesso. Evitar autorização baseada só em role ou unidade informada no body.

## 6. Testes de segurança obrigatórios

- PHARMACIST sem vínculo não acessa o local.
- Farmacêutico vinculado a A não acessa estoque de B.
- Profissional vinculado a A e B mantém estoques separados.
- RECEPTIONIST não acessa revisão técnica, autorização ou ajuste de estoque.
- COORDINATOR não dispensa por padrão.
- ADMIN não recebe autorização técnica por padrão.
- RT expirado/revogado não autoriza operação RT.
- Conta inativa ou sem 2FA não executa operações profissionais.
- Documento de outro cidadão/local não pode ser acessado alterando ID.
- Medicamento não habilitado no local não aparece como opção de retirada.
- Duas dispensações concorrentes não consomem o mesmo saldo.
- Transferência não credita destino antes de recebimento.
- Ajustes e movimentos históricos não podem ser editados/excluídos por APIs comuns.

## 7. Decisões ainda necessárias antes de migração executável

1. Identificar formalmente farmácias, depósitos centrais e locais especializados existentes.
2. Definir quais permissões operacionais serão atribuídas a atendentes.
3. Definir autoridade municipal que poderá nomear/substituir RT e aprovar ajustes.
4. Definir requisitos e retenção de documentos com a gestão e assessoria jurídica/sanitária.
5. Escolher e configurar storage privado para imagens/documentos, após verificar credenciais, backup e política de acesso.
6. Definir códigos/programas e regras por medicamento; CEAF só quando o serviço estiver habilitado.
7. Definir política de reserva e prazo por programa/categoria.

Nenhuma dessas decisões deve ser inventada ou codificada como se já estivesse aprovada.

## 8. Proteção de produção

Esta especificação não altera schema, banco, usuários, agendamentos ou deploy. Quando a implementação for iniciada, as migrações serão aditivas e validadas em ambiente isolado com dados sintéticos, sem usar os registros oficiais existentes.


## 9. Implementação inicial registrada na branch

Além do desenho acima, a branch contém agora:
- modelos Prisma `PharmacyStaffPermission` e `PharmacyTechnicalResponsibility`;
- enum de permissões operacionais e situação da designação de RT;
- migração aditiva `20261209203000_pharmacy_permissions_and_rt`;
- cadastro de novo farmacêutico com `unitIds`, validando unidades ativas e criando todos os vínculos na mesma transação;
- formulário administrativo com seleção múltipla de unidades para o farmacêutico;
- concessão/revogação de permissões por local, com motivo, vigência, auditoria e exigência de 2FA para permissões técnicas;
- listagem de farmácias autorizadas ao profissional, considerando habilitação, validade da permissão e situação da unidade;
- proteção da remoção de vínculo: bloqueia a operação enquanto existir designação RT ativa e revoga permissões locais ao remover o vínculo, sem apagar histórico.

Rotas incluídas:
- `POST /api/admin/pharmacy/locations/:locationId/permissions`
- `DELETE /api/admin/pharmacy/permissions/:permissionId`
- `GET /api/pharmacy/locations`

Limites ainda intencionais:
- não existe ainda tela/rota para cadastrar e habilitar estabelecimentos farmacêuticos;
- não foi implementada rota para nomear ou encerrar RT, pois a autoridade municipal formalmente delegada e o procedimento documental ainda precisam ser definidos;
- as rotas operacionais de estoque e dispensação ainda não existem;
- a tela de administração de permissões por farmácia ainda precisa ser construída;
- não há integração de storage para imagens/documentos;
- nenhuma migração foi aplicada e nenhuma validação Prisma/runtime foi executada.

Esses limites impedem que o módulo seja tratado como pronto para operação. A próxima fase deve completar a gestão dos locais farmacêuticos e sua habilitação antes de liberar operações.


### Complemento da implementação de permissões

- O cadastro de farmacêutico agora recebe `unitIds` e cria os vínculos múltiplos em transação única; a interface administrativa apresenta seleção múltipla.
- A rota de concessão aceita apenas profissionais ativos e farmácias habilitadas. Permissões técnicas exigem perfil PHARMACIST, 2FA ativo e vínculo com a unidade da farmácia.
- A listagem operacional considera permissões vigentes, habilitação do local e unidade ativa.
- A desativação de farmacêutico revoga suas permissões locais; se houver designação RT ativa, a desativação fica bloqueada até o encerramento formal.
- A remoção de vínculo de unidade bloqueia RT ativo e revoga permissões daquele local, mantendo os registros históricos.
- A nomeação/encerramento de RT continua sem endpoint: não será criada uma atribuição automática nem presumida autoridade de nomeação.


## 10. Gestão administrativa dos estabelecimentos

A branch agora inclui a primeira gestão administrativa dos locais farmacêuticos:
- cadastro de farmácia central, farmácia de unidade e estabelecimento especializado;
- código interno único, município, endereço e vínculo opcional à unidade de saúde;
- estabelecimentos do tipo Unidade exigem vínculo com uma unidade de saúde;
- todo novo cadastro começa como `PENDING` e inativo;
- registro de protocolo/ato, autoridade emissora, início/fim de vigência e observações;
- ativação somente com protocolo, autoridade e início de vigência já alcançado; se houver unidade vinculada, ela precisa estar ativa;
- suspensão exige justificativa registrada; estabelecimentos suspensos, pendentes ou vencidos ficam indisponíveis;
- alteração de tipo ou unidade vinculada exige suspender primeiro a habilitação;
- ações administrativas são registradas na auditoria.

Rotas:
- `GET /api/admin/pharmacy/locations`
- `POST /api/admin/pharmacy/locations`
- `PATCH /api/admin/pharmacy/locations/:locationId`
- `PATCH /api/admin/pharmacy/locations/:locationId/habilitation`

O painel administrativo ganhou a seção **Farmácias municipais**, separada da tela de unidades de saúde.

A habilitação geral do estabelecimento não substitui a habilitação específica de programas como CEAF, nem autoriza automaticamente medicamentos controlados ou condições especiais de armazenamento. Essas regras serão vinculadas ao catálogo e ao local em etapa própria. O upload e a guarda de documentos comprobatórios ainda não estão implementados; por enquanto são registrados os dados de referência do ato.


## 11. Catálogo e elegibilidade por estabelecimento

A branch também passou a incluir a primeira implementação do catálogo:
- cadastro e edição de medicamentos com código opcional único, nome, princípio ativo, concentração, forma, apresentação, unidade de medida, classificação, exigência de receita, categoria controlada e instruções de armazenamento;
- medicamento controlado exige categoria regulatória e receita obrigatória; categoria controlada não pode ser usada em outras classificações;
- inativação lógica preserva referências e histórico; não existe exclusão física pela API;
- regras por medicamento + farmácia + programa, com unicidade composta;
- programas previstos: municipal básico, CEAF, controlados e outros;
- regras começam desabilitadas; ativação exige medicamento e estabelecimento vigentes/habilitados;
- medicamento especializado só pode ser configurado no programa CEAF; exige referência de autorização, autoridade e vigência;
- medicamento controlado só pode ser configurado no programa CONTROLLED, com categoria e referência formal de autorização;
- condição de cadeia fria exige confirmação explícita de estrutura adequada no estabelecimento;
- documentos exigidos e observações podem ser registrados por regra;
- ações de cadastro, atualização, inativação e habilitação/desabilitação de regras geram auditoria.

Rotas:
- `GET /api/admin/pharmacy/medications`
- `POST /api/admin/pharmacy/medications`
- `PATCH /api/admin/pharmacy/medications/:medicationId`
- `GET /api/admin/pharmacy/medications/:medicationId/rules`
- `PUT /api/admin/pharmacy/medications/:medicationId/rules/:locationId/:program`

A regra significa somente que o local está configurado para atender aquele medicamento/programa. **Não representa estoque, saldo disponível, reserva, autorização clínica individual nem promessa de retirada.** O cidadão ainda não deve receber indicação de disponibilidade. Estoque por lote, validade, reservas, transferências e dispensação permanecem fora desta etapa.

A imagem ilustrativa do medicamento também permanece pendente de integração com storage privado. Nenhum arquivo ou base64 é gravado nesta fase.

## 12. Estoque inicial por lote e recebimento

A primeira camada de estoque foi adicionada à branch:
- MedicationBatch identifica medicamento + local + fabricante + número do lote;
- guarda fabricação, validade, documento de origem, quantidade recebida, saldo físico e situação;
- restrições no banco impedem quantidade inicial não positiva, saldo negativo ou saldo maior que o total recebido;
- StockMovement registra cada entrada/saída como evento append-only; UPDATE e DELETE são bloqueados por trigger no PostgreSQL;
- recebimento só ocorre para medicamento ativo, regra vigente e local habilitado/vigente;
- lote vencido não pode ser recebido;
- recebimentos adicionais do mesmo lote e mesma validade são somados ao saldo e geram novo movimento;
- um lote bloqueado, recolhido, em quarentena ou vencido não aceita novo recebimento;
- consulta apresenta saldo por lote e resumo de unidades disponíveis fisicamente, bloqueadas e lotes vencidos.

Rotas administrativas iniciais:
- GET /api/admin/pharmacy/locations/:locationId/stock
- POST /api/admin/pharmacy/locations/:locationId/stock/receipts

Limites importantes:
- nesta etapa, somente ADMIN consegue registrar e consultar recebimentos; o acesso de farmacêuticos/estoquistas será conectado depois às permissões granulares por local, com 2FA e segregação de funções;
- ainda não existem rotas para perdas, bloqueio/desbloqueio, inventário, ajustes ou transferências;
- o saldo físico não é saldo dispensável: não há reserva, validação de prescrição individual nem confirmação de entrega;
- não há baixa por dispensação nesta etapa;
- a tela de estoque ainda será construída;
- a migração ainda não foi aplicada a nenhum banco real.

A próxima etapa deverá adicionar bloqueios/quarentena/recolhimento e inventário com divergência auditada, antes de liberar transferências ou dispensação.

## 13. Bloqueios, perdas e inventário físico

A branch inclui uma primeira camada administrativa de controle:
- lote pode ser marcado como disponível, quarentena, bloqueado ou recolhido; motivo obrigatório e evento de auditoria;
- lote vencido ou recolhido não pode ser reativado como disponível;
- perda exige quantidade positiva, motivo e referência documental opcional; atualização de saldo usa condição atômica para impedir saldo negativo;
- inventário captura fotografia do saldo por lote e local;
- apenas um inventário aberto/em contagem/aguardando aprovação por farmácia;
- cada lote precisa ser contado; divergência exige justificativa;
- envio do inventário bloqueia novas contagens;
- aprovação/rejeição exige outro administrador, diferente de quem abriu ou contou;
- aprovação cria movimentos ADJUSTMENT imutáveis para cada divergência e atualiza saldo na mesma transação;
- rejeição não altera saldo;
- a quantidade física pode superar a soma das entradas documentadas quando um ajuste positivo é aprovado; o movimento de ajuste registra a diferença, mantendo a trilha histórica.

Rotas administrativas:
- PATCH /api/admin/pharmacy/locations/:locationId/stock/batches/:batchId/status
- POST /api/admin/pharmacy/locations/:locationId/stock/batches/:batchId/losses
- POST /api/admin/pharmacy/locations/:locationId/inventory
- PATCH /api/admin/pharmacy/inventory/:sessionId/counts/:countId
- POST /api/admin/pharmacy/inventory/:sessionId/submit
- POST /api/admin/pharmacy/inventory/:sessionId/review

Limites mantidos:
- rotas nesta etapa restritas a ADMIN; permissões granulares de estoque para farmacêuticos e estoquistas serão conectadas após testes de segregação;
- não existe tela de estoque/inventário;
- ainda não existem transferências entre locais, reservas ou dispensação;
- nenhuma migração foi aplicada a banco real;
- o inventário é por lote; movimentos durante inventário são reconciliados comparando contagem com saldo atual no momento da aprovação, sem sobrescrever a trilha de movimentos.

## 14. Transferências entre farmácias

A branch passa a incluir um fluxo inicial de transferência entre locais:
- solicitação identifica origem, destino e lotes/quantidades; origem e destino precisam ser diferentes e ambos habilitados/vigentes;
- cada medicamento precisa ter regra de atendimento ativa e vigente no destino;
- solicitação não baixa nem reserva saldo;
- aprovação é segregada: solicitante não pode aprovar;
- despacho é segregado: aprovador não pode executar o despacho;
- no despacho, o saldo da origem é decrementado atomicamente e cada lote gera movimento TRANSFER_OUT;
- o destino não recebe crédito no despacho;
- recebimento exige conferência de todos os itens, quantidade integral e conferente diferente do despachante;
- só após conferência o sistema cria/atualiza o lote correspondente no destino e registra TRANSFER_IN;
- lote mantém fabricante, número e validade; conflitos de validade ou lote bloqueado impedem crédito;
- transferência e movimentos ficam relacionados por referência, preservando rastreabilidade.

Rotas administrativas:
- GET /api/admin/pharmacy/transfers
- POST /api/admin/pharmacy/transfers
- POST /api/admin/pharmacy/transfers/:transferId/approve
- POST /api/admin/pharmacy/transfers/:transferId/dispatch
- POST /api/admin/pharmacy/transfers/:transferId/receive

Limites e salvaguardas:
- fluxo ainda restrito a ADMIN enquanto as permissões granulares por local e 2FA não forem integradas e testadas;
- divergência física no recebimento não credita parcialmente o lote: a transferência permanece pendente para apuração, sem criar saldo fictício;
- não existe cancelamento após despacho nem fluxo de ocorrência de transporte nesta entrega;
- reservas e dispensação ainda não estão implementadas;
- nenhuma migração foi aplicada a banco real.

## 15. Permissões operacionais por estabelecimento

As rotas de estoque, inventário e transferências passam a validar a permissão específica do usuário para o estabelecimento envolvido. O perfil PHARMACIST, por si só, não concede acesso operacional.

- O farmacêutico precisa estar ativo, com 2FA habilitado, e possuir vínculo à HealthUnit quando o local estiver associado a uma unidade.
- A permissão deve estar vigente (validFrom/validUntil), não revogada, e o estabelecimento deve estar ativo, habilitado e dentro da vigência.
- O ADMIN mantém supervisão global, mas continua sujeito ao middleware de 2FA.
- O perfil RECEPTIONIST permanece limitado a COUNTER_INTAKE e DOCUMENT_VIEW na listagem de locais; não recebe permissões de estoque, inventário, transferências, catálogo técnico ou dispensação.
- O recebimento de transferência no destino tem permissão própria STOCK_TRANSFER_RECEIVE, separada da solicitação e aprovação na origem.
- Acesso ao saldo exige uma das permissões operacionais de estoque ou REPORT_VIEW.
- Entrada de lote exige STOCK_RECEIVE.
- Bloqueio, perdas e ações de ajuste solicitadas exigem STOCK_ADJUST_REQUEST.
- Abertura, contagem e envio do inventário exigem INVENTORY_COUNT.
- Aprovação do inventário exige STOCK_ADJUST_APPROVE, além da segregação de quem iniciou/contou.
- Solicitação de transferência exige STOCK_TRANSFER_REQUEST na origem; aprovação e despacho exigem STOCK_TRANSFER_APPROVE na origem; recebimento exige STOCK_TRANSFER_RECEIVE no destino.
- A remoção do vínculo à unidade revoga as permissões locais associadas, preservando os registros históricos.

A enumeração de permissões é extensível e a migração de STOCK_TRANSFER_RECEIVE é aditiva. O painel administrativo já permite conceder, consultar e revogar permissões por estabelecimento. Ainda faltam a interface operacional de estoque para farmacêuticos, a configuração formal de RT e testes de integração em ambiente isolado com usuários fictícios. A implementação não deve ser considerada pronta para produção até que essas etapas e a revisão de segurança estejam concluídas.

## 16. Interface operacional inicial

A interface de estoque foi adicionada ao painel administrativo e à área do farmacêutico:
- seleção do estabelecimento autorizado;
- resumo de saldo disponível no estoque físico, saldo bloqueado e lotes vencidos;
- consulta de lotes por medicamento, fabricante, número, validade e situação;
- recebimento de lote com medicamento habilitado para o estabelecimento, fabricante, lote, fabricação, validade, quantidade e documento;
- bloqueio, quarentena e recolhimento com justificativa;
- registro de perdas com quantidade e motivo;
- abertura de inventário, contagem por lote, envio para aprovação e revisão segregada;
- solicitação, aprovação, despacho e conferência de transferências;
- conferência de quantidade por item no recebimento. Divergências não creditam saldo e precisam de apuração separada.

A interface respeita as permissões locais e esconde/desabilita operações sem autorização; o backend continua sendo a autoridade final e valida cada operação. O painel deixa explícito que saldo físico não significa disponibilidade para dispensação.

Limitações conhecidas desta etapa:
- a interface permite incluir múltiplos lotes em uma mesma solicitação de transferência;
- a ocorrência de divergência durante transporte ainda depende de fluxo formal próprio; a conferência rejeita a operação sem crédito parcial;
- o histórico exibe as últimas 50 movimentações por estabelecimento, com medicamento, lote, quantidade, responsável, data, documento e motivo;
- não há testes de integração com banco isolado nem validação visual manual em navegador;
- a etapa de reservas e dispensação ainda não foi iniciada.

## 17. Estado consolidado após a interface operacional

Esta seção atualiza os estados históricos descritos nas etapas anteriores:
- permissões locais já estão conectadas às rotas de estoque, inventário e transferências;
- o painel administrativo e a área do farmacêutico já possuem interface operacional inicial;
- a lista de medicamentos para recebimento é filtrada pelas regras vigentes do estabelecimento;
- o acesso do farmacêutico exige 2FA, vínculo à unidade quando aplicável e permissão local válida;
- ações de aprovação, despacho e recebimento são limitadas pela segregação de funções também na interface, além da validação obrigatória no backend;
- no recebimento de transferência, a equipe informa a quantidade fisicamente conferida; qualquer divergência é rejeitada sem crédito parcial;
- a consulta de estoque é permitida apenas a quem tem uma permissão operacional compatível;
- o ADMIN mantém supervisão global sujeita à autenticação de dois fatores.

O CI da branch valida schema Prisma, geração do cliente, sintaxe do backend e frontend e testes automatizados existentes. Isso não equivale a teste de integração com banco ou validação visual em navegador. A interface suporta múltiplos lotes por solicitação de transferência e consulta das últimas 50 movimentações por estabelecimento. A paginação e filtros avançados do histórico poderão ser ampliados posteriormente.

Continuam pendentes antes de integração: teste isolado de ponta a ponta com contas fictícias, revisão de segurança das permissões, formalização do fluxo de responsável técnico e armazenamento privado para imagens/documentos. Reservas e dispensação foram implementadas na etapa 18, mas ainda precisam de teste integrado e validação visual. Nenhuma migração desta branch foi aplicada ao banco oficial e nenhum dado oficial foi alterado.

## 18. Reservas e dispensação

### Regras implementadas
- A reserva é vinculada ao cadastro municipal existente (`PatientRecord`), ao estabelecimento e a um lote específico.
- A reserva não reduz `quantityOnHand`; ela reduz somente o saldo disponível calculado como estoque físico menos reservas ativas e não expiradas.
- O prazo é configurável por regra de medicamento/programa, de 1 a 168 horas, com padrão de 48 horas.
- A regra também define documentos obrigatórios. O farmacêutico confirma individualmente os documentos exigidos; a confirmação fica registrada na reserva.
- Medicamentos que exigem receita precisam de referência da receita. CEAF e controlados continuam sujeitos às regras e autorizações aplicáveis.
- A reserva só é criada após validação da habilitação da farmácia, regra vigente, lote disponível e cidadão pertencente ao município atendido.
- Operações de reserva usam transação serializável para reduzir risco de duas reservas comprometerem o mesmo saldo.
- Reservas expiradas deixam de reduzir o saldo disponível imediatamente pelo critério de validade. Ao atualizar a fila, são marcadas como expiradas e recebem movimento de liberação no histórico.
- Cancelamento exige justificativa e libera a quantidade sem alterar o saldo físico.
- A dispensação exige permissão `DISPENSE`, 2FA para farmacêutico, confirmação da identidade, conferência documental e reserva ativa/vigente.
- Antes da baixa física, o backend revalida que a farmácia vinculada à reserva continua ativa, habilitada, dentro da vigência e no município do cidadão. Se perder a habilitação, a entrega é bloqueada e a reserva permanece preservada para tratamento pela equipe.
- A baixa física e o movimento `DISPENSE` são gravados na mesma transação que encerra a reserva e cria o registro de entrega.
- Perdas, bloqueios, inventários e transferências não podem consumir quantidades comprometidas em reservas ativas.

### Limitações desta etapa
- A referência da receita/documento e o checklist conferido são registrados, mas os arquivos digitais ainda não são enviados ou armazenados; o storage privado permanece pendente.
- O cidadão pode escolher, no catálogo do próprio município, qualquer farmácia ativa e habilitada que tenha regra vigente para o medicamento/programa. A solicitação, reserva e retirada ficam vinculadas à farmácia escolhida.
- Depois de criada a reserva, a retirada ocorre no estabelecimento que a mantém. Para retirar em outro local, é necessário fluxo formal de transferência e nova reserva; o sistema não redireciona saldo ou reserva silenciosamente.
- A expiração é refletida imediatamente no cálculo de saldo e consolidada no estado/histórico quando a fila de reservas é consultada. Ainda não há tarefa agendada externa para atualizar reservas sem acesso à fila.
- O comprovante formal de dispensação e assinatura/recibo do cidadão ainda precisam ser desenvolvidos.
- Não foram realizados testes de integração com banco isolado nem validação visual manual em navegador.
- Nenhuma migração foi aplicada ao banco oficial e nenhum dado oficial foi alterado.

## 19. Solicitação de medicamentos pelo cidadão

- O cidadão autenticado consulta o catálogo das farmácias municipais habilitadas do próprio município.
- O catálogo mostra combinações medicamento/programa/local com regra vigente e identifica se há saldo disponível ou se o pedido ficará aguardando reposição; não expõe lote, quantidade física ou quantidade reservada.
- A disponibilidade é uma fotografia no momento da consulta. O backend revalida habilitação, regra, validade dos lotes e saldo no envio do pedido.
- O pedido é vinculado ao mesmo `PatientRecord` municipal, medicamento, programa e farmácia escolhida. O cidadão não fica limitado à farmácia da unidade de referência: pode selecionar qualquer estabelecimento habilitado no catálogo do município, desde que a regra local daquele medicamento/programa esteja vigente.
- Um pedido em aberto para o mesmo medicamento impede duplicidade pelo mesmo cadastro.
- Estados previstos: recebido, em análise, aguardando documentos, aprovado para próxima etapa, não aprovado, cancelado e concluído.
- O pedido do cidadão **não cria reserva**, não bloqueia saldo e não garante dispensação. A reserva só pode ocorrer depois da análise da equipe farmacêutica e da conferência documental.
- O cidadão pode cancelar enquanto o pedido ainda estiver recebido ou aguardando documentos. Depois que a análise começa, a alteração depende da equipe.
- O portal apresenta os pedidos e suas atualizações, sem expor dados de lote ou estoque interno.
- Receita e demais documentos ainda não são anexados nesta etapa: o armazenamento privado precisa ser configurado antes de receber arquivos de saúde.

### Pendências do fluxo cidadão/equipe
- Integrar a fila de pedidos com a tela operacional de reservas/dispensação.
- Configurar armazenamento privado e controles de acesso para documentos.
- Teste integrado isolado e revisão de permissões antes de qualquer integração oficial.

## 20. Fila de análise farmacêutica dos pedidos do cidadão

- A fila é filtrada por farmácia e só pode ser consultada por ADMIN ou farmacêutico com permissão vigente `TECHNICAL_REVIEW`, vínculo à unidade quando aplicável e 2FA ativo.
- A equipe pode iniciar a análise, solicitar documentos complementares ou recusar o pedido com justificativa.
- Transições permitidas: `REQUESTED → IN_REVIEW`, `REQUESTED → WAITING_DOCUMENTS`, `REQUESTED → REJECTED`, `IN_REVIEW → WAITING_DOCUMENTS`, `IN_REVIEW → REJECTED`, `WAITING_DOCUMENTS → IN_REVIEW` e `WAITING_DOCUMENTS → REJECTED`.
- Não existe ação de aprovação isolada: o pedido só passa a `APPROVED` na mesma transação que cria a reserva, após validação de cidadão, farmácia, medicamento, programa, lote, validade, documentos e saldo.
- A criação da reserva aceita o identificador do pedido e confirma que ele está em análise, que cidadão, medicamento, programa e farmácia correspondem ao pedido e que a quantidade reservada não supera a solicitada.
- A reserva e o movimento de estoque são criados na transação; o pedido passa para `APPROVED` na mesma transação. Se qualquer etapa falhar, nenhuma das alterações é confirmada.
- O profissional precisa conferir os documentos exigidos pela regra local antes de marcar a confirmação e criar a reserva. O campo de referência de receita não substitui o documento original.
- A fila mostra apenas dados administrativos mínimos e documentos mascarados; não expõe CPF/CNS completos.

## 21. Histórico e comprovante de dispensação do cidadão

- O cidadão autenticado consulta exclusivamente as dispensações associadas ao seu próprio `PatientRecord`.
- O endpoint não aceita identificador de cidadão enviado pelo navegador; a identidade é resolvida pela sessão autenticada.
- O histórico apresenta medicamento, concentração, quantidade, data/hora efetiva da entrega, farmácia, município, profissional responsável e referência documental quando registrada.
- O comprovante usa o identificador da dispensação como referência rastreável. A impressão é gerada a partir do registro definitivo, que só nasce na mesma transação da baixa física e da confirmação da entrega.
- Não há comprovante para reservas, pedidos pendentes ou entregas não confirmadas.
- O cidadão pode atualizar a lista e imprimir cada comprovante. Não há alteração do registro histórico pela interface do cidadão.
