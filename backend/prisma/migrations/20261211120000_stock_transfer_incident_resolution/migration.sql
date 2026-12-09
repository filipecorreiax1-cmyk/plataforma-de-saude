ALTER TABLE "StockTransferIncident"
  ADD COLUMN "resolvedById" TEXT,
  ADD COLUMN "resolvedAt" TIMESTAMP(3),
  ADD COLUMN "resolutionNote" VARCHAR(1000),
  ADD COLUMN "resolutionDocumentReference" VARCHAR(160),
  ADD COLUMN "resolutionItems" JSONB;

ALTER TABLE "StockTransferIncident"
  ADD CONSTRAINT "StockTransferIncident_resolvedById_fkey"
  FOREIGN KEY ("resolvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "StockTransferIncident_resolvedById_resolvedAt_idx"
  ON "StockTransferIncident"("resolvedById", "resolvedAt");