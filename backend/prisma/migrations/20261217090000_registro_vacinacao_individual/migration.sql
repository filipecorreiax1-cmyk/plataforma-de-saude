CREATE TABLE "VaccinationRecord" (
  "id" TEXT NOT NULL,
  "patientRecordId" TEXT NOT NULL,
  "vaccineId" TEXT NOT NULL,
  "healthUnitId" TEXT NOT NULL,
  "encounterId" TEXT NOT NULL,
  "administeredById" TEXT NOT NULL,
  "administeredAt" TIMESTAMP(3) NOT NULL,
  "dose" VARCHAR(80) NOT NULL,
  "batchNumber" VARCHAR(100) NOT NULL,
  "manufacturer" VARCHAR(160),
  "administrationSite" VARCHAR(120),
  "notes" VARCHAR(1000),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "VaccinationRecord_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "VaccinationRecord_encounterId_key" ON "VaccinationRecord"("encounterId");
CREATE INDEX "VaccinationRecord_patientRecordId_administeredAt_idx" ON "VaccinationRecord"("patientRecordId", "administeredAt");
CREATE INDEX "VaccinationRecord_healthUnitId_administeredAt_idx" ON "VaccinationRecord"("healthUnitId", "administeredAt");
CREATE INDEX "VaccinationRecord_vaccineId_administeredAt_idx" ON "VaccinationRecord"("vaccineId", "administeredAt");
CREATE INDEX "VaccinationRecord_administeredById_administeredAt_idx" ON "VaccinationRecord"("administeredById", "administeredAt");

ALTER TABLE "VaccinationRecord" ADD CONSTRAINT "VaccinationRecord_patientRecordId_fkey"
  FOREIGN KEY ("patientRecordId") REFERENCES "PatientRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "VaccinationRecord" ADD CONSTRAINT "VaccinationRecord_vaccineId_fkey"
  FOREIGN KEY ("vaccineId") REFERENCES "Vaccine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "VaccinationRecord" ADD CONSTRAINT "VaccinationRecord_healthUnitId_fkey"
  FOREIGN KEY ("healthUnitId") REFERENCES "HealthUnit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "VaccinationRecord" ADD CONSTRAINT "VaccinationRecord_encounterId_fkey"
  FOREIGN KEY ("encounterId") REFERENCES "InPersonEncounter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "VaccinationRecord" ADD CONSTRAINT "VaccinationRecord_administeredById_fkey"
  FOREIGN KEY ("administeredById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
