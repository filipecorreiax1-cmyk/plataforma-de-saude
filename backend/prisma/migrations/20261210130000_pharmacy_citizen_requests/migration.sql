CREATE TYPE "PharmacyCitizenRequestStatus" AS ENUM ('REQUESTED','IN_REVIEW','WAITING_DOCUMENTS','APPROVED','REJECTED','CANCELLED','FULFILLED');

CREATE TABLE "PharmacyCitizenRequest" (
  "id" TEXT NOT NULL,
  "patientRecordId" TEXT NOT NULL,
  "medicationId" TEXT NOT NULL,
  "pharmacyLocationId" TEXT NOT NULL,
  "program" "PharmacyProgram" NOT NULL,
  "requestedQuantity" INTEGER NOT NULL,
  "prescriptionReference" VARCHAR(160),
  "notes" VARCHAR(500),
  "status" "PharmacyCitizenRequestStatus" NOT NULL DEFAULT 'REQUESTED',
  "reviewNotes" VARCHAR(500),
  "reviewedById" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PharmacyCitizenRequest_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PharmacyCitizenRequest_requestedQuantity_check" CHECK ("requestedQuantity" > 0),
  CONSTRAINT "PharmacyCitizenRequest_patientRecordId_fkey" FOREIGN KEY ("patientRecordId") REFERENCES "PatientRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "PharmacyCitizenRequest_medicationId_fkey" FOREIGN KEY ("medicationId") REFERENCES "Medication"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "PharmacyCitizenRequest_pharmacyLocationId_fkey" FOREIGN KEY ("pharmacyLocationId") REFERENCES "PharmacyLocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "PharmacyCitizenRequest_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "PharmacyCitizenRequest_patientRecordId_status_createdAt_idx" ON "PharmacyCitizenRequest"("patientRecordId","status","createdAt");
CREATE INDEX "PharmacyCitizenRequest_pharmacyLocationId_status_createdAt_idx" ON "PharmacyCitizenRequest"("pharmacyLocationId","status","createdAt");
CREATE INDEX "PharmacyCitizenRequest_medicationId_pharmacyLocationId_program_idx" ON "PharmacyCitizenRequest"("medicationId","pharmacyLocationId","program");
