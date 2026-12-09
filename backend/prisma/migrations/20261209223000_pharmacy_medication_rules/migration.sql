-- Catálogo e regras de elegibilidade por estabelecimento.
-- Migração aditiva: não altera nem remove registros existentes.
CREATE TYPE "PharmacyProgram" AS ENUM ('MUNICIPAL_BASIC', 'CEAF', 'CONTROLLED', 'OTHER');

CREATE TABLE "PharmacyMedicationRule" (
  "id" TEXT NOT NULL,
  "medicationId" TEXT NOT NULL,
  "pharmacyLocationId" TEXT NOT NULL,
  "program" "PharmacyProgram" NOT NULL DEFAULT 'MUNICIPAL_BASIC',
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "requiresColdChain" BOOLEAN NOT NULL DEFAULT false,
  "storageConfirmed" BOOLEAN NOT NULL DEFAULT false,
  "authorizationReference" VARCHAR(160),
  "authorizationAuthority" VARCHAR(160),
  "validFrom" TIMESTAMP(3),
  "validUntil" TIMESTAMP(3),
  "requiredDocuments" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "notes" VARCHAR(1000),
  "configuredById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PharmacyMedicationRule_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PharmacyMedicationRule_medicationId_pharmacyLocationId_program_key"
 ON "PharmacyMedicationRule"("medicationId", "pharmacyLocationId", "program");
CREATE INDEX "PharmacyMedicationRule_pharmacyLocationId_program_enabled_idx"
 ON "PharmacyMedicationRule"("pharmacyLocationId", "program", "enabled");
CREATE INDEX "PharmacyMedicationRule_medicationId_enabled_idx"
 ON "PharmacyMedicationRule"("medicationId", "enabled");

ALTER TABLE "PharmacyMedicationRule"
 ADD CONSTRAINT "PharmacyMedicationRule_medicationId_fkey"
 FOREIGN KEY ("medicationId") REFERENCES "Medication"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 ADD CONSTRAINT "PharmacyMedicationRule_pharmacyLocationId_fkey"
 FOREIGN KEY ("pharmacyLocationId") REFERENCES "PharmacyLocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 ADD CONSTRAINT "PharmacyMedicationRule_configuredById_fkey"
 FOREIGN KEY ("configuredById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
