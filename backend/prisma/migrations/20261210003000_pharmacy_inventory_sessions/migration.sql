CREATE TYPE "InventorySessionStatus" AS ENUM ('OPEN','COUNTING','PENDING_APPROVAL','APPROVED','REJECTED','CANCELLED');

CREATE TABLE "InventorySession" (
 "id" TEXT NOT NULL,
 "pharmacyLocationId" TEXT NOT NULL,
 "status" "InventorySessionStatus" NOT NULL DEFAULT 'OPEN',
 "note" VARCHAR(500),
 "createdById" TEXT NOT NULL,
 "reviewedById" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "submittedAt" TIMESTAMP(3),
 "reviewedAt" TIMESTAMP(3),
 "reviewNote" VARCHAR(500),
 CONSTRAINT "InventorySession_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "InventorySession_pharmacyLocationId_status_createdAt_idx"
 ON "InventorySession"("pharmacyLocationId","status","createdAt");
ALTER TABLE "InventorySession"
 ADD CONSTRAINT "InventorySession_pharmacyLocationId_fkey" FOREIGN KEY ("pharmacyLocationId") REFERENCES "PharmacyLocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 ADD CONSTRAINT "InventorySession_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 ADD CONSTRAINT "InventorySession_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "InventoryCount" (
 "id" TEXT NOT NULL,
 "sessionId" TEXT NOT NULL,
 "batchId" TEXT NOT NULL,
 "expectedQuantity" INTEGER NOT NULL,
 "countedQuantity" INTEGER,
 "discrepancyReason" VARCHAR(500),
 "countedById" TEXT,
 "countedAt" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "InventoryCount_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "InventoryCount_expectedQuantity_check" CHECK ("expectedQuantity" >= 0),
 CONSTRAINT "InventoryCount_countedQuantity_check" CHECK ("countedQuantity" IS NULL OR "countedQuantity" >= 0)
);
CREATE UNIQUE INDEX "InventoryCount_sessionId_batchId_key" ON "InventoryCount"("sessionId","batchId");
CREATE INDEX "InventoryCount_batchId_idx" ON "InventoryCount"("batchId");
ALTER TABLE "InventoryCount"
 ADD CONSTRAINT "InventoryCount_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "InventorySession"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 ADD CONSTRAINT "InventoryCount_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "MedicationBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 ADD CONSTRAINT "InventoryCount_countedById_fkey" FOREIGN KEY ("countedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
