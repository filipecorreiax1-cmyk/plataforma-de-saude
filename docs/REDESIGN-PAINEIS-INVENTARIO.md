# Inventário técnico de referência — redesign dos painéis

Snapshot inspecionado na branch-base `feature/modulo-farmaceutico-arquitetura`, commit `9c03f4466321cc03c5e37c1a92a5e359f15aa52f`, antes de alterações de interface.

## Dimensão dos arquivos inspecionados

- `public/staff.html`: 33.793 caracteres.
- `public/staff.js`: 153.914 caracteres.
- `public/styles.css`: 87.361 caracteres.
- `backend/src/server.js`: 266.024 caracteres.
- Rotas Express declaradas no servidor: 131 (contagem estática de declarações `app.get/post/patch/put/delete`).

Essas medidas são uma referência de inspeção, não uma avaliação de qualidade ou cobertura de testes.

## Inventário DOM

- 218 ocorrências de atributos `id`.
- 217 IDs únicos.
- 1 colisão: `assignment-unit`, presente em dois selects diferentes.

Os dois elementos estão em:
1. `unit-staff-assignment-form` — vincular profissional (enfermeiro, recepcionista, farmacêutico ou coordenador) à unidade.
2. `unit-assignment-form` — vincular médico à unidade.

O JavaScript usa o seletor `$("#assignment-unit")`, que retorna somente o primeiro elemento correspondente. O carregamento e a submissão do segundo formulário também usam esse seletor. A inspeção indica que o segundo select pode não ser populado e que a submissão pode ler o valor do primeiro select. Tratar como defeito preexistente a investigar/testar separadamente; não corrigir silenciosamente dentro do redesign, pois envolve um identificador e comportamento funcional existente.

## Formulários identificados

- `staff-form`
- `unit-form`
- `unit-staff-assignment-form`
- `unit-hours-form`
- `closure-form`
- `unit-assignment-form`
- `pharmacy-location-form`
- `pharmacy-rt-form`
- `medication-catalog-form`
- `pharmacy-permission-form`
- `confirm-2fa`
- `period-form`
- `vaccine-form`
- `event-form`
- `walkin-new-patient-form`
- `walkin-encounter-form`

Os IDs acima são pontos de ancoragem do comportamento atual. Preservá-los, salvo correção específica aprovada e acompanhada de atualização de todos os consumidores e testes.

## Navegação atual

O menu lateral atual está dentro de `admin-area` e possui nove destinos identificados por `data-admin-target`:
- overview
- units
- staff
- pharmacy
- stock
- periods
- appointments
- vaccines
- security

Os símbolos atuais são caracteres Unicode (por exemplo, ⌂, ✚, ♙ e ▤), não uma biblioteca consistente de ícones. A padronização deverá manter os destinos, rótulos, acessibilidade e eventos, substituindo somente a apresentação do símbolo quando possível.

Os painéis de médico, enfermagem, recepção e farmácia não possuem a mesma navegação lateral administrativa. O cabeçalho compartilhado atual tem marca, identidade do funcionário e botão de sair; não foi identificado no HTML atual um campo de pesquisa geral nem uma central unificada de notificações.

## Listeners observados no JavaScript

Listeners diretos encontrados por inspeção estática:
- Recepção: busca de cidadão, cadastro, registro de chegada, filtros de fila, unidade, atualização, solicitações, agendamentos e fila.
- Enfermagem: unidade, atualização da fila, ações e submissões da fila.
- Farmácia: catálogo, permissões, responsável técnico, histórico e lista de estabelecimentos.
- Administração: unidades, profissionais, períodos, feriados/fechamentos e outros formulários.
- Há também listener delegado de `keydown` no documento.

A lista de seletores de eventos observados na inspeção inclui:
`#walkin-search-results`, `#walkin-lookup`, `#walkin-new-patient-form`, `#walkin-encounter-form`, `#walkin-encounter-queue`, `#reception-unit`, `#reception-refresh`, `#nurse-refresh`, `#nurse-unit`, `#nurse-queue`, `#med-classification`, `#medication-catalog-form`, `#pharmacy-permission-location`, `#pharmacy-permission-type`, `#pharmacy-permission-form`, `#pharmacy-permission-list`, `#pharmacy-rt-location`, `#pharmacy-rt-history-location`, `#pharmacy-rt-form`, `#pharmacy-rt-list`, `#pharmacy-location-list`, `#unit-hours-unit`, `#closure-scope`, `#closure-list`, `#period-unit`, `#period-doctor`, `#new-role`, `#unit-list`, `#reception-service-requests`, `#reception-appointments`, `#reception-queue` e `#period-recurring`.

A lista não substitui análise do código de cada handler; eventos delegados e handlers atribuídos via propriedades também precisam ser preservados.

## Chamadas API observadas no staff.js

Recepção:
- `/api/reception/units`
- `/api/reception/appointments`
- `/api/reception/queue`
- `/api/reception/service-requests`
- `/api/reception/service-request-schedules`
- `/api/reception/encounters`
- `/api/reception/patient-records/lookup`
- `/api/reception/patient-records`
- `/api/reception/check-in`
- `/api/reception/check-ins`

Enfermagem:
- `/api/nurse/units`
- `/api/nurse/encounters`

Autenticação:
- `/api/auth/me`
- `/api/auth/logout`

Administração:
- `/api/admin/staff`
- `/api/admin/units`
- `/api/admin/closures`
- `/api/admin/recurring-periods`
- `/api/admin/period-schedules`
- `/api/admin/vaccines`
- `/api/admin/immunization-events`
- `/api/appointments`

Farmácia:
- `/api/admin/pharmacy/medications`
- `/api/admin/pharmacy/locations`
- `/api/admin/pharmacy/permissions`
- `/api/admin/pharmacy/technical-responsibilities`
- `/api/admin/pharmacy/transfers`
- `/api/admin/pharmacy/inventory`
- `/api/pharmacy/locations`
- `/api/pharmacy/transfer-destinations`
- `/api/pharmacy/locations/:locationId/patient-lookup`
- Rotas adicionais de estoque, reservas, pedidos, movimentações e dispensação.

Não alterar caminhos, métodos, payloads, respostas ou regras de autorização como parte de uma mudança puramente visual.

## Escopo CSS e riscos

- `staff.html` carrega o mesmo `styles.css` usado pelo site.
- Existem regras globais e regras específicas de administração, incluindo seletores `.admin-*`, `.staff-*`, `body.is-admin-layout` e `body:has(#staff-identity)`.
- O redesign deverá usar uma raiz exclusiva para o painel interno e seletores descendentes escopados. Evitar alterar regras globais de `body`, `header`, `button`, `input`, `form` e elementos do portal público.
- O CSS atual contém breakpoints e estilos para o menu administrativo móvel; revisar e reaproveitar antes de criar outra implementação.
- O cabeçalho atual tem logout funcional. O novo layout deve manter o mesmo ID e comportamento, ou fazer uma migração coordenada e testada.

## Baseline de testes

Esta coleta foi estática via arquivos do repositório. Não foram executados testes de navegador, autenticação, chamadas API, acessibilidade automatizada ou viewport. Não declarar esses testes aprovados até executá-los em QA.
