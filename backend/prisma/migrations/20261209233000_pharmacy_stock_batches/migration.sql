-- Lotes e livro-razão inicial de estoque.
-- Migração estritamente aditiva: nenhuma tabela ou linha existente é removida/alterada.
CREATE TYPE "MedicationBatchStatus" AS ENUM ('AVAILABLE', 'QUARANTINE', 'BLOCKED', 'RECALLED', 'EXPIRED', 'DEPLETED');
CREATE TYPE "StockMovementType" AS ENUM ('RECEIPT', 'LOSS', 'ADJUSTMENT', 'TRANSFER_OUT', 'TRANSFER_IN', 'DISPENSE', 'RESERVATION_HOLD', 'RESERVATION_RELEASE');

CREATE TABLE "MedicationBatch" (
  "id" TEXT NOT NULL,
  "medicationId" TEXT NOT NULL,
  "pharmacyLocationId" TEXT NOT NULL,
  "manufacturer" VARCHAR(160) NOT NULL,
  "batchNumber" VARCHAR(100) NOT NULL,
  "manufacturedAt" DATE,
  "expiresAt" DATE NOT NULL,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "sourceDocumentReference" VARCHAR(160),
  "quantityReceived" INTEGER NOT NULL,
  "quantityOnHand" INTEGER NOT NULL,
  "status" "MedicationBatchStatus" NOT NULL DEFAULT 'AVAILABLE',
  "receivedById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "MedicationBatch_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "MedicationBatch_quantityReceived_check" CHECK ("quantityReceived" > 0),
  CONSTRAINT "MedicationBatch_quantityOnHand_check" CHECK ("quantityOnHand" >= 0 AND "quantityOnHand" <= "quantityReceived"),
  CONSTRAINT "MedicationBatch_manufacturedAt_check" CHECK ("manufacturedAt" IS NULL OR "manufacturedAt" <= "expiresAt")
);
CREATE UNIQUE INDEX "MedicationBatch_medicationId_pharmacyLocationId_manufacturer_batchNumber_key"
 ON "MedicationBatch"("medicationId", "pharmacyLocationId", "manufacturer", "batchNumber");
CREATE INDEX "MedicationBatch_pharmacyLocationId_status_expiresAt_idx"
 ON "MedicationBatch"("pharmacyLocationId", "status", "expiresAt");
CREATE INDEX "MedicationBatch_medicationId_pharmacyLocationId_expiresAt_idx"
 ON "MedicationBatch"("medicationId", "pharmacyLocationId", "expiresAt");
ALTER TABLE "MedicationBatch"
 ADD CONSTRAINT "MedicationBatch_medicationId_fkey" FOREIGN KEY ("medicationId") REFERENCES "Medication"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 ADD CONSTRAINT "MedicationBatch_pharmacyLocationId_fkey" FOREIGN KEY ("pharmacyLocationId") REFERENCES "PharmacyLocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 ADD CONSTRAINT "MedicationBatch_receivedById_fkey" FOREIGN KEY ("receivedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "StockMovement" (
  "id" TEXT NOT NULL,
  "batchId" TEXT NOT NULL,
  "pharmacyLocationId" TEXT NOT NULL,
  "movementType" "StockMovementType" NOT NULL,
  "quantity" INTEGER NOT NULL,
  "sourceLocationId" TEXT,
  "destinationLocationId" TEXT,
  "referenceType" VARCHAR(60),
  "referenceId" VARCHAR(100),
  "documentReference" VARCHAR(160),
  "reason" VARCHAR(500),
  "actorId" TEXT NOT NULL,
  "approvedById" TEXT,
  "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StockMovement_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "StockMovement_quantity_check" CHECK ("quantity" > 0)
);
CREATE INDEX "StockMovement_pharmacyLocationId_createdAt_idx" ON "StockMovement"("pharmacyLocationId", "createdAt");
CREATE INDEX "StockMovement_batchId_createdAt_idx" ON "StockMovement"("batchId", "createdAt");
CREATE INDEX "StockMovement_movementType_createdAt_idx" ON "StockMovement"("movementType", "createdAt");
ALTER TABLE "StockMovement"
 ADD CONSTRAINT "StockMovement_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "MedicationBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 ADD CONSTRAINT "StockMovement_pharmacyLocationId_fkey" FOREIGN KEY ("pharmacyLocationId") REFERENCES "PharmacyLocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 ADD CONSTRAINT "StockMovement_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- O livro-razão não pode ser reescrito por operações SQL comuns.
CREATE OR REPLACE FUNCTION prevent_stock_movement_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'StockMovement is append-only; register a compensating movement instead';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "StockMovement_no_update" BEFORE UPDATE OR DELETE ON "StockMovement"
 FOR EACH ROW EXECUTE FUNCTION prevent_stock_movement_mutation();
