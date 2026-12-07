CREATE TABLE "DwellingTransfer" (
    "id" TEXT NOT NULL,
    "dwellingId" TEXT NOT NULL,
    "fromMicroAreaId" TEXT NOT NULL,
    "toMicroAreaId" TEXT NOT NULL,
    "transferredById" TEXT NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "transferredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DwellingTransfer_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "DwellingTransfer_dwellingId_transferredAt_idx" ON "DwellingTransfer"("dwellingId", "transferredAt");
CREATE INDEX "DwellingTransfer_fromMicroAreaId_transferredAt_idx" ON "DwellingTransfer"("fromMicroAreaId", "transferredAt");
CREATE INDEX "DwellingTransfer_toMicroAreaId_transferredAt_idx" ON "DwellingTransfer"("toMicroAreaId", "transferredAt");

ALTER TABLE "DwellingTransfer" ADD CONSTRAINT "DwellingTransfer_dwellingId_fkey" FOREIGN KEY ("dwellingId") REFERENCES "Dwelling"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DwellingTransfer" ADD CONSTRAINT "DwellingTransfer_fromMicroAreaId_fkey" FOREIGN KEY ("fromMicroAreaId") REFERENCES "MicroArea"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DwellingTransfer" ADD CONSTRAINT "DwellingTransfer_toMicroAreaId_fkey" FOREIGN KEY ("toMicroAreaId") REFERENCES "MicroArea"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DwellingTransfer" ADD CONSTRAINT "DwellingTransfer_transferredById_fkey" FOREIGN KEY ("transferredById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
