ALTER TYPE "StockTransferStatus" ADD VALUE IF NOT EXISTS 'RETURN_PENDING';

CREATE TABLE "StockTransferIncidentPhysicalReceipt" (
  "id" TEXT NOT NULL,
  "incidentId" TEXT NOT NULL,
  "confirmedById" TEXT NOT NULL,
  "documentReference" VARCHAR(160) NOT NULL,
  "items" JSONB NOT NULL,
  "confirmedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StockTransferIncidentPhysicalReceipt_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "StockTransferIncidentPhysicalReceipt_incidentId_key"
  ON "StockTransferIncidentPhysicalReceipt"("incidentId");
CREATE INDEX "StockTransferIncidentPhysicalReceipt_confirmedById_confirmedAt_idx"
  ON "StockTransferIncidentPhysicalReceipt"("confirmedById", "confirmedAt");

ALTER TABLE "StockTransferIncidentPhysicalReceipt"
  ADD CONSTRAINT "StockTransferIncidentPhysicalReceipt_incidentId_fkey"
  FOREIGN KEY ("incidentId") REFERENCES "StockTransferIncident"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StockTransferIncidentPhysicalReceipt"
  ADD CONSTRAINT "StockTransferIncidentPhysicalReceipt_confirmedById_fkey"
  FOREIGN KEY ("confirmedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;