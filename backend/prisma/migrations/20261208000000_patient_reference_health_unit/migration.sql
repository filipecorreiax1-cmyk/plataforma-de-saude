ALTER TABLE "PatientRecord"
ADD COLUMN "referenceHealthUnitId" TEXT;

CREATE INDEX "PatientRecord_referenceHealthUnitId_idx"
ON "PatientRecord"("referenceHealthUnitId");

ALTER TABLE "PatientRecord"
ADD CONSTRAINT "PatientRecord_referenceHealthUnitId_fkey"
FOREIGN KEY ("referenceHealthUnitId")
REFERENCES "HealthUnit"("id")
ON DELETE RESTRICT
ON UPDATE CASCADE;
