CREATE TYPE "StockTransferReturnStatus" AS ENUM ('PENDING', 'DISPATCHED', 'RECEIVED');

CREATE TABLE "StockTransferReturn" (
  "id" TEXT NOT NULL,
  "transferId" TEXT NOT NULL,
  "status" "StockTransferReturnStatus" NOT NULL DEFAULT 'PENDING',
  "items" JSONB NOT NULL,
  "createdById" TEXT NOT NULL,
  "dispatchedById" TEXT,
  "receivedById" TEXT,
  "dispatchDocumentReference" VARCHAR(160),
  "receiptDocumentReference" VARCHAR(160),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "dispatchedAt" TIMESTAMP(3),
  "receivedAt" TIMESTAMP(3),
  CONSTRAINT "StockTransferReturn_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "StockTransferReturn_transferId_key" ON "StockTransferReturn"("transferId");
CREATE INDEX "StockTransferReturn_status_createdAt_idx" ON "StockTransferReturn"("status", "createdAt");

ALTER TABLE "StockTransferReturn"
  ADD CONSTRAINT "StockTransferReturn_transferId_fkey"
  FOREIGN KEY ("transferId") REFERENCES "StockTransfer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StockTransferReturn"
  ADD CONSTRAINT "StockTransferReturn_createdById_fkey"
  FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StockTransferReturn"
  ADD CONSTRAINT "StockTransferReturn_dispatchedById_fkey"
  FOREIGN KEY ("dispatchedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StockTransferReturn"
  ADD CONSTRAINT "StockTransferReturn_receivedById_fkey"
  FOREIGN KEY ("receivedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;