CREATE TYPE "MedicationReservationStatus" AS ENUM ('ACTIVE','RELEASED','EXPIRED','DISPENSED');

ALTER TABLE "PharmacyMedicationRule"
 ADD COLUMN "reservationHours" INTEGER NOT NULL DEFAULT 48,
 ADD CONSTRAINT "PharmacyMedicationRule_reservationHours_check" CHECK ("reservationHours" BETWEEN 1 AND 168);

CREATE TABLE "MedicationReservation" (
 "id" TEXT NOT NULL,
 "pharmacyLocationId" TEXT NOT NULL,
 "patientRecordId" TEXT NOT NULL,
 "batchId" TEXT NOT NULL,
 "quantity" INTEGER NOT NULL,
 "status" "MedicationReservationStatus" NOT NULL DEFAULT 'ACTIVE',
 "prescriptionReference" VARCHAR(160),
 "program" "PharmacyProgram" NOT NULL DEFAULT 'MUNICIPAL_BASIC',
 "notes" VARCHAR(500),
 "createdById" TEXT NOT NULL,
 "releasedById" TEXT,
 "releaseReason" VARCHAR(500),
 "expiresAt" TIMESTAMP(3) NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL,
 "releasedAt" TIMESTAMP(3),
 "dispensedAt" TIMESTAMP(3),
 CONSTRAINT "MedicationReservation_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "MedicationReservation_quantity_check" CHECK ("quantity" > 0),
 CONSTRAINT "MedicationReservation_expiry_check" CHECK ("expiresAt" > "createdAt")
);
CREATE INDEX "MedicationReservation_pharmacyLocationId_status_expiresAt_idx" ON "MedicationReservation"("pharmacyLocationId","status","expiresAt");
CREATE INDEX "MedicationReservation_patientRecordId_status_createdAt_idx" ON "MedicationReservation"("patientRecordId","status","createdAt");
CREATE INDEX "MedicationReservation_batchId_status_expiresAt_idx" ON "MedicationReservation"("batchId","status","expiresAt");
ALTER TABLE "MedicationReservation"
 ADD CONSTRAINT "MedicationReservation_pharmacyLocationId_fkey" FOREIGN KEY ("pharmacyLocationId") REFERENCES "PharmacyLocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 ADD CONSTRAINT "MedicationReservation_patientRecordId_fkey" FOREIGN KEY ("patientRecordId") REFERENCES "PatientRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 ADD CONSTRAINT "MedicationReservation_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "MedicationBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 ADD CONSTRAINT "MedicationReservation_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 ADD CONSTRAINT "MedicationReservation_releasedById_fkey" FOREIGN KEY ("releasedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "Dispensation" (
 "id" TEXT NOT NULL,
 "reservationId" TEXT NOT NULL,
 "pharmacyLocationId" TEXT NOT NULL,
 "patientRecordId" TEXT NOT NULL,
 "batchId" TEXT NOT NULL,
 "quantity" INTEGER NOT NULL,
 "documentReference" VARCHAR(160),
 "deliveredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "dispensedById" TEXT NOT NULL,
 "notes" VARCHAR(500),
 CONSTRAINT "Dispensation_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "Dispensation_quantity_check" CHECK ("quantity" > 0)
);
CREATE UNIQUE INDEX "Dispensation_reservationId_key" ON "Dispensation"("reservationId");
CREATE INDEX "Dispensation_pharmacyLocationId_deliveredAt_idx" ON "Dispensation"("pharmacyLocationId","deliveredAt");
CREATE INDEX "Dispensation_patientRecordId_deliveredAt_idx" ON "Dispensation"("patientRecordId","deliveredAt");
CREATE INDEX "Dispensation_batchId_deliveredAt_idx" ON "Dispensation"("batchId","deliveredAt");
ALTER TABLE "Dispensation"
 ADD CONSTRAINT "Dispensation_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "MedicationReservation"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 ADD CONSTRAINT "Dispensation_pharmacyLocationId_fkey" FOREIGN KEY ("pharmacyLocationId") REFERENCES "PharmacyLocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 ADD CONSTRAINT "Dispensation_patientRecordId_fkey" FOREIGN KEY ("patientRecordId") REFERENCES "PatientRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 ADD CONSTRAINT "Dispensation_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "MedicationBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 ADD CONSTRAINT "Dispensation_dispensedById_fkey" FOREIGN KEY ("dispensedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
