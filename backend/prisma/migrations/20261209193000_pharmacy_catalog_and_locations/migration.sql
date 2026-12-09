-- Migration aditiva: catálogo farmacêutico e locais de farmácia.
-- Não atualiza nem remove registros existentes.

CREATE TYPE "MedicationClassification" AS ENUM ('BASIC', 'SPECIALIZED', 'CONTROLLED', 'OTHER');
CREATE TYPE "ControlledMedicationCategory" AS ENUM ('ANTIMICROBIAL', 'CONTROLLED_A', 'CONTROLLED_B', 'CONTROLLED_C', 'OTHER');
CREATE TYPE "MedicationImageStatus" AS ENUM ('ACTIVE', 'REPLACED', 'REJECTED');
CREATE TYPE "PharmacyLocationType" AS ENUM ('CENTRAL', 'UNIT', 'SPECIALIZED');
CREATE TYPE "PharmacyHabilitationStatus" AS ENUM ('PENDING', 'ACTIVE', 'SUSPENDED', 'EXPIRED');

CREATE TABLE "Medication" (
    "id" TEXT NOT NULL,
    "code" TEXT,
    "name" TEXT NOT NULL,
    "activeIngredient" TEXT NOT NULL,
    "concentration" TEXT NOT NULL,
    "pharmaceuticalForm" TEXT NOT NULL,
    "presentation" TEXT NOT NULL,
    "unitOfMeasure" TEXT NOT NULL,
    "classification" "MedicationClassification" NOT NULL DEFAULT 'BASIC',
    "requiresPrescription" BOOLEAN NOT NULL DEFAULT true,
    "controlledCategory" "ControlledMedicationCategory",
    "storageInstructions" VARCHAR(1000),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT NOT NULL,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Medication_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "MedicationImage" (
    "id" TEXT NOT NULL,
    "medicationId" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "mimeType" VARCHAR(80) NOT NULL,
    "byteSize" INTEGER NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "altText" VARCHAR(240) NOT NULL,
    "status" "MedicationImageStatus" NOT NULL DEFAULT 'ACTIVE',
    "uploadedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "replacedAt" TIMESTAMP(3),
    CONSTRAINT "MedicationImage_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PharmacyLocation" (
    "id" TEXT NOT NULL,
    "healthUnitId" TEXT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "PharmacyLocationType" NOT NULL,
    "municipality" TEXT NOT NULL,
    "address" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT false,
    "habilitationStatus" "PharmacyHabilitationStatus" NOT NULL DEFAULT 'PENDING',
    "habilitatedFrom" TIMESTAMP(3),
    "habilitatedUntil" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PharmacyLocation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Medication_code_key" ON "Medication"("code");
CREATE INDEX "Medication_name_active_idx" ON "Medication"("name", "active");
CREATE INDEX "Medication_activeIngredient_concentration_idx" ON "Medication"("activeIngredient", "concentration");
CREATE INDEX "Medication_classification_active_idx" ON "Medication"("classification", "active");

CREATE UNIQUE INDEX "MedicationImage_storageKey_key" ON "MedicationImage"("storageKey");
CREATE INDEX "MedicationImage_medicationId_status_createdAt_idx" ON "MedicationImage"("medicationId", "status", "createdAt");

CREATE UNIQUE INDEX "PharmacyLocation_code_key" ON "PharmacyLocation"("code");
CREATE INDEX "PharmacyLocation_healthUnitId_active_idx" ON "PharmacyLocation"("healthUnitId", "active");
CREATE INDEX "PharmacyLocation_municipality_type_habilitationStatus_idx" ON "PharmacyLocation"("municipality", "type", "habilitationStatus");

ALTER TABLE "Medication" ADD CONSTRAINT "Medication_createdById_fkey"
FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Medication" ADD CONSTRAINT "Medication_updatedById_fkey"
FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "MedicationImage" ADD CONSTRAINT "MedicationImage_medicationId_fkey"
FOREIGN KEY ("medicationId") REFERENCES "Medication"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MedicationImage" ADD CONSTRAINT "MedicationImage_uploadedById_fkey"
FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PharmacyLocation" ADD CONSTRAINT "PharmacyLocation_healthUnitId_fkey"
FOREIGN KEY ("healthUnitId") REFERENCES "HealthUnit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PharmacyLocation" ADD CONSTRAINT "PharmacyLocation_createdById_fkey"
FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
