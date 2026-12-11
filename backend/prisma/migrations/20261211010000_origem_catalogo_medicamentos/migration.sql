-- Additive metadata only: existing medication records remain municipal by default.
CREATE TYPE "MedicationCatalogOrigin" AS ENUM ('MUNICIPAL', 'RENAME');

ALTER TABLE "Medication"
  ADD COLUMN "catalogOrigin" "MedicationCatalogOrigin" NOT NULL DEFAULT 'MUNICIPAL',
  ADD COLUMN "sourceKey" VARCHAR(240),
  ADD COLUMN "sourceEdition" VARCHAR(80),
  ADD COLUMN "fundingComponent" VARCHAR(120),
  ADD COLUMN "sourceReference" VARCHAR(500);

CREATE UNIQUE INDEX "Medication_sourceKey_key" ON "Medication"("sourceKey");
CREATE INDEX "Medication_catalogOrigin_active_idx" ON "Medication"("catalogOrigin", "active");
