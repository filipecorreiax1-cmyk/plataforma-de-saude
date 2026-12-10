-- Permissão específica para conferir e receber transferências no estoque de destino.
ALTER TYPE "PharmacyPermissionType" ADD VALUE IF NOT EXISTS 'STOCK_TRANSFER_RECEIVE';
