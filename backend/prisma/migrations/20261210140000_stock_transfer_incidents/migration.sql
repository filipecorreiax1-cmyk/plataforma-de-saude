-- Registro formal de divergência no recebimento. Não altera saldos nem movimentos.
ALTER TYPE "StockTransferStatus" ADD VALUE 'INCIDENT';

CREATE TABLE "StockTransferIncident" (
  "id" TEXT NOT NULL,
  "transferId" TEXT NOT NULL,
  "reportedById" TEXT NOT NULL,
  "documentReference" VARCHAR(160) NOT NULL,
  "incidentType" VARCHAR(40) NOT NULL,
  "details" VARCHAR(1000) NOT NULL,
  "reportedItems" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StockTransferIncident_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "StockTransferIncident_transferId_key" ON "StockTransferIncident"("transferId");
CREATE INDEX "StockTransferIncident_reportedById_createdAt_idx" ON "StockTransferIncident"("reportedById","createdAt");

ALTER TABLE "StockTransferIncident"
  ADD CONSTRAINT "StockTransferIncident_transferId_fkey"
  FOREIGN KEY ("transferId") REFERENCES "StockTransfer"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "StockTransferIncident_reportedById_fkey"
  FOREIGN KEY ("reportedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
