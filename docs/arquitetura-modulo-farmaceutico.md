# Saúde Perto — Arquitetura do módulo farmacêutico

Status: especificação técnica inicial, ainda não implementada.
Base de referência: commit `1a66038f464e332358e12006e59923076be0df47`.
Branch: `feature/modulo-farmaceutico-arquitetura`.

## 1. Objetivos e limites

Integrar a assistência farmacêutica ao Saúde Perto existente, reutilizando identidade, autenticação, unidades, cadastro municipal e auditoria. Não criar um portal separado nem duplicar cadastro de cidadãos.

A regra de atendimento aprovada é: o cidadão pode retirar em qualquer farmácia municipal habilitada para o medicamento/programa, respeitando estoque, documentação, autorização e condições sanitárias.

O módulo não substitui SIGAF, sistemas nacionais, prontuário ou sistemas oficiais de controle especial. Integrações futuras dependem de autorização, pactuação e validação técnica.

## 2. Estruturas existentes a reutilizar

- `User`: identidade, função, conta ativa e autenticação em duas etapas.
- `PatientRecord`: cadastro municipal único do cidadão; dispensações devem apontar para este registro, sem copiar CPF/CNS para novas tabelas.
- `HealthUnit`: unidades e situação de funcionamento.
- `HealthUnitStaff`: vínculo de profissionais por unidade. A combinação unidade+usuário permite múltiplas unidades.
- `AuditEvent`: trilha geral existente, complementada por eventos específicos de estoque e dispensação quando necessário.

Não reutilizar permissões de recepção como autorização farmacêutica. Criar verificações de permissão específicas para farmácia.

## 3. Modelo de domínio proposto

### Catálogo e locais

- `Medication`: catálogo municipal único; nome, princípio ativo, concentração, forma farmacêutica, apresentação, unidade de medida, classificação, exigência de receita, condição de armazenamento, ativo/inativo e código de identificação quando aplicável.
- `MedicationImage` (ou metadados de imagem em Medication): referência a arquivo, MIME type, tamanho, texto alternativo, autor do envio, data e estado. A imagem é ilustrativa e não substitui conferência de nome, concentração, apresentação, fabricante e lote.
- `PharmacyLocation`: local físico de estoque, associado a uma HealthUnit quando fizer parte de uma unidade; deve permitir estoque central municipal sem inventar uma unidade assistencial. Registrar município, tipo, habilitação, situação e dados operacionais.
- `PharmacyMedicationRule`: associação entre medicamento/categoria/programa e locais habilitados para dispensar, com vigência, requisitos e motivo. Não inferir que toda unidade pode dispensar qualquer medicamento.

### Lotes e movimentações

- `MedicationBatch`: medicamento, local de estoque, lote do fabricante, validade, fabricação quando disponível, origem, documento, quantidade recebida, saldo atual, situação e datas de auditoria.
- `StockMovement`: livro de movimentações imutável, com tipo, quantidade, origem/destino, lote, documento, autor, aprovador, justificativa, referência externa e data.
- `StockTransfer` e itens: solicitação, aprovação, separação, envio, recebimento, divergência e cancelamento. A transferência não pode creditar o destino antes da conferência de recebimento.
- Inventário: sessão de contagem, contagens por lote, divergências, justificativas e aprovação. Ajustes geram novos movimentos; nunca sobrescrevem o histórico.

O saldo disponível deve ser calculado/atualizado transacionalmente: saldo físico apto menos reservas ativas. Quantidades vencidas, bloqueadas, recolhidas ou em quarentena não são disponíveis.

### Atendimento e dispensação

- `PharmacyRequest`: solicitação vinculada a `PatientRecord`, com origem, situação, programa e dados mínimos necessários.
- `PharmacyDocument`: metadados e referência segura para receita, laudo ou documento, tipo, validade, status de conferência e autor. Arquivos não devem ficar públicos.
- `Dispensation`: cidadão, farmácia escolhida, profissional avaliador, profissional que entrega, estado, datas e referência à autorização.
- `DispensationItem`: medicamento, quantidade autorizada/entregue, lote(s), unidade de medida e eventuais saldos pendentes.
- `MedicationReservation`: farmácia, solicitação/dispensação, lote(s), quantidade, estado, expiração, renovação justificada e responsáveis.
- `PharmacyEvent`: histórico append-only de alterações relevantes, com ator, ação, entidade, data e justificativa.

A modelagem final deve permitir uma dispensação com vários lotes, entrega parcial autorizada e saldo pendente sem registrar como entregue o que não foi recebido.

## 4. Permissões e responsabilidades

Permissões devem ser verificadas no backend em cada rota e em cada operação, não apenas ocultadas na interface.

- Atendente: localizar cidadão, confirmar dados administrativos, receber documentos e encaminhar. Não avalia receita, não autoriza dispensação e não altera estoque sem designação explícita para uma tarefa operacional permitida.
- Farmacêutico: avaliação técnica e dispensação dentro das atribuições, protocolos e locais aos quais está vinculado.
- Responsável técnico: designação formal por local/serviço, com vigência, substituição e histórico. Não decorre automaticamente do papel PHARMACIST.
- Gestor municipal de assistência farmacêutica: indicadores e operações municipais conforme delegação explícita.
- Coordenador: consulta administrativa dentro de escopo autorizado; não ganha poderes de dispensação automaticamente.
- ADMIN: administra contas, unidades e permissões; não recebe competência técnica automaticamente.

A designação formal de RT deve ser uma entidade própria, separada de Role, com local, profissional, início/fim de vigência, ato/documento de designação, autor e auditoria.

## 5. Regras transacionais obrigatórias

1. Entrada só credita saldo após conferência e confirmação.
2. Transferência usa estados e confirmação no destino; divergências ficam registradas.
3. Reserva reduz disponibilidade, mas não dá baixa física definitiva.
4. Dispensação baixa estoque somente após confirmação efetiva da entrega.
5. Bloquear saldo negativo e dupla reserva/dupla dispensação concorrente.
6. Bloquear lotes vencidos, recolhidos, bloqueados ou em quarentena.
7. Aplicar FEFO quando adequado ao medicamento e às regras de armazenamento.
8. Cancelamento/expiração libera reserva apenas se o lote continuar apto.
9. Ajustes e perdas exigem motivo, ator e autorização conforme política.
10. Não apagar movimentações; corrigir com eventos compensatórios.
11. Usar transações, locks/controle de concorrência e chaves de idempotência nas operações críticas.
12. Toda operação deve validar unidade, função, vínculo, habilitação do local e escopo do medicamento.

## 6. Imagens ilustrativas

A imagem pertence ao cadastro do medicamento, não ao lote. Deve aceitar formatos raster seguros (PNG, JPEG, WebP), limitar tamanho e dimensões, validar o conteúdo real do arquivo, remover metadados desnecessários e servir por URL controlada/autorizada. Não aceitar SVG ou HTML enviado pelo usuário sem sanitização especializada.

Preferir armazenamento de objetos privado com URL de leitura controlada; guardar no banco somente chave, MIME type, tamanho, texto alternativo e auditoria. Não gravar data URL/base64 de imagem em cada registro de medicamento. Exibir imagem padrão quando não houver imagem cadastrada. A interface deve avisar que a imagem é ilustrativa e nunca usar imagem como critério único de identificação.

Antes de escolher o provedor de armazenamento, validar disponibilidade, credenciais, limites, backup, exclusão/substituição, acesso privado e compatibilidade com deploy Vercel. Não presumir integração de storage já configurada.

## 7. Segurança e privacidade

- Minimização de dados: referenciar PatientRecord e não duplicar CPF/CNS.
- Receitas e documentos com acesso restrito, URL temporária/controlada e política de retenção.
- Não expor documentos em endpoints públicos ou logs.
- Mascarar identificadores em telas e respostas gerais.
- Exigir 2FA para perfis profissionais conforme política institucional.
- Segregar acesso por local, função e programa.
- Registrar acesso e ações sensíveis.
- Definir retenção documental com gestão municipal e assessoria jurídica/sanitária; não inventar prazo legal.
- Segredos e credenciais somente em variáveis seguras, nunca no repositório.

## 8. Ordem de implementação

1. Revisar e fechar a matriz de permissões e vínculos de PHARMACIST.
2. Implementar designação formal de RT e permissões específicas.
3. Implementar catálogo e imagens com armazenamento seguro.
4. Implementar locais, regras de habilitação e lotes.
5. Implementar entradas, transferências, inventário, perdas e ajustes.
6. Implementar solicitação, documentos, avaliação e autorização.
7. Implementar reservas, retirada em qualquer farmácia habilitada e dispensação.
8. Implementar painéis, alertas e relatórios.
9. Testes unitários, integração, concorrência, autorização e regressão.
10. Revisão de segurança, migração compatível, backup e implantação gradual.

## 9. Proteção dos dados oficiais e critérios de implantação

- Não executar UPDATE/DELETE em usuários, agendamentos, unidades ou demais dados oficiais existentes.
- Não usar contas ou registros oficiais existentes como massa de teste.
- Não limpar, recriar ou substituir o banco.
- As migrações devem ser aditivas e compatíveis, com rollback planejado e revisão SQL.
- Validar migração primeiro em ambiente isolado com dados sintéticos, quando o usuário autorizar retomar a preparação desse ambiente.
- Só liberar no oficial após CI, testes, revisão de migração, backup verificado, smoke tests e plano de reversão.
- Não afirmar que o módulo está pronto enquanto os fluxos reais não estiverem implementados e testados.

## 10. Questões que permanecem configuráveis

- Quais unidades municipais serão formalmente habilitadas como farmácias e quais serão estoque central.
- Quais medicamentos/programas cada local poderá dispensar.
- Prazos de reserva e critérios de renovação por categoria/programa.
- Requisitos documentais por medicamento/programa.
- Política municipal de retenção de documentos.
- Provedor de armazenamento de imagens e documentos.

Estas decisões devem ser cadastráveis/configuráveis por gestão autorizada, sem codificar uma regra clínica ou administrativa não confirmada.


## Mudança do local de retirada pelo cidadão

O cidadão pode solicitar a mudança de uma reserva ativa para outra farmácia municipal habilitada, desde que a unidade de destino tenha regra vigente para o mesmo medicamento e programa. A solicitação não altera a reserva por si só.

A equipe da farmácia de origem revisa a solicitação e a encaminha ao fluxo existente de transferência de estoque. A reserva passa para o estado interno `TRANSFERRING` somente no despacho físico; até lá permanece ativa na origem. O despacho não libera uma nova reserva nem permite dispensação durante o transporte.

A farmácia de destino precisa confirmar o recebimento integral, sem divergência, e continuar habilitada. Só então a mesma reserva é vinculada ao lote e à farmácia de destino, com novo prazo calculado pela regra vigente e nova movimentação de reserva. A operação preserva o identificador da reserva e o histórico.

Se houver ocorrência, a solicitação fica `PENDING`, a reserva permanece em `TRANSFERRING` e nenhuma dispensação é permitida. A conferência física só conclui a mudança quando a quantidade integral reservada é aceita, sem quarentena, devolução ou falta. Recebimento parcial, avaria, quarentena, falta ou devolução mantêm a mudança pendente para resolução da equipe. O fluxo não cria uma segunda reserva nem credita quantidade não aceita.
