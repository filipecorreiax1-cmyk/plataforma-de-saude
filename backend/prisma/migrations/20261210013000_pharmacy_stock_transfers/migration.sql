CREATE TYPE "StockTransferStatus" AS ENUM ('REQUESTED','APPROVED','DISPATCHED','RECEIVED','REJECTED','CANCELLED');

CREATE TABLE "StockTransfer" (
 "id" TEXT NOT NULL,
 "sourceLocationId" TEXT NOT NULL,
 "destinationLocationId" TEXT NOT NULL,
 "status" "StockTransferStatus" NOT NULL DEFAULT 'REQUESTED',
 "requestNote" VARCHAR(500),
 "decisionNote" VARCHAR(500),
 "documentReference" VARCHAR(160),
 "requestedById" TEXT NOT NULL,
 "approvedById" TEXT,
 "dispatchedById" TEXT,
 "receivedById" TEXT,
 "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "approvedAt" TIMESTAMP(3),
 "dispatchedAt" TIMESTAMP(3),
 "receivedAt" TIMESTAMP(3),
 CONSTRAINT "StockTransfer_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "StockTransfer_distinct_locations_check" CHECK ("sourceLocationId" <> "destinationLocationId")
);
CREATE INDEX "StockTransfer_sourceLocationId_status_requestedAt_idx" ON "StockTransfer"("sourceLocationId","status","requestedAt");
CREATE INDEX "StockTransfer_destinationLocationId_status_requestedAt_idx" ON "StockTransfer"("destinationLocationId","status","requestedAt");
ALTER TABLE "StockTransfer"
 ADD CONSTRAINT "StockTransfer_sourceLocationId_fkey" FOREIGN KEY ("sourceLocationId") REFERENCES "PharmacyLocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 ADD CONSTRAINT "StockTransfer_destinationLocationId_fkey" FOREIGN KEY ("destinationLocationId") REFERENCES "PharmacyLocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 ADD CONSTRAINT "StockTransfer_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 ADD CONSTRAINT "StockTransfer_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 ADD CONSTRAINT "StockTransfer_dispatchedById_fkey" FOREIGN KEY ("dispatchedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 ADD CONSTRAINT "StockTransfer_receivedById_fkey" FOREIGN KEY ("receivedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "StockTransferItem" (
 "id" TEXT NOT NULL,
 "transferId" TEXT NOT NULL,
 "sourceBatchId" TEXT NOT NULL,
 "receivedBatchId" TEXT,
 "quantity" INTEGER NOT NULL,
 CONSTRAINT "StockTransferItem_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "StockTransferItem_quantity_check" CHECK ("quantity" > 0)
);
CREATE UNIQUE INDEX "StockTransferItem_transferId_sourceBatchId_key" ON "StockTransferItem"("transferId","sourceBatchId");
CREATE INDEX "StockTransferItem_sourceBatchId_idx" ON "StockTransferItem"("sourceBatchId");
CREATE INDEX "StockTransferItem_receivedBatchId_idx" ON "StockTransferItem"("receivedBatchId");
ALTER TABLE "StockTransferItem"
 ADD CONSTRAINT "StockTransferItem_transferId_fkey" FOREIGN KEY ("transferId") REFERENCES "StockTransfer"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 ADD CONSTRAINT "StockTransferItem_sourceBatchId_fkey" FOREIGN KEY ("sourceBatchId") REFERENCES "MedicationBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 ADD CONSTRAINT "StockTransferItem_receivedBatchId_fkey" FOREIGN KEY ("receivedBatchId") REFERENCES "MedicationBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
