CREATE TYPE "StockTransferIncidentStatus" AS ENUM ('OPEN', 'UNDER_REVIEW', 'RESOLVED');
ALTER TABLE "StockTransferIncident"
  ADD COLUMN "status" "StockTransferIncidentStatus" NOT NULL DEFAULT 'OPEN',
  ADD COLUMN "reviewedById" TEXT,
  ADD COLUMN "reviewedAt" TIMESTAMP(3),
  ADD COLUMN "reviewNote" VARCHAR(500);

ALTER TABLE "StockTransferIncident"
  ADD CONSTRAINT "StockTransferIncident_reviewedById_fkey"
  FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
