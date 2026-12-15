ALTER TABLE "InPersonEncounter" ADD COLUMN "attendingDoctorId" TEXT;

CREATE TABLE "ClinicalRecord" (
  "id" TEXT NOT NULL,
  "encounterId" TEXT,
  "appointmentId" TEXT,
  "doctorId" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "complaintHistory" VARCHAR(4000) NOT NULL,
  "evaluation" VARCHAR(6000) NOT NULL,
  "diagnosis" VARCHAR(3000),
  "conduct" VARCHAR(6000) NOT NULL,
  "prescriptions" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "exams" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "referrals" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "signedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ClinicalRecord_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ClinicalRecord_exactly_one_source_check" CHECK (("encounterId" IS NULL) <> ("appointmentId" IS NULL))
);

CREATE UNIQUE INDEX "ClinicalRecord_encounterId_version_key" ON "ClinicalRecord"("encounterId", "version");
CREATE UNIQUE INDEX "ClinicalRecord_appointmentId_version_key" ON "ClinicalRecord"("appointmentId", "version");
CREATE INDEX "ClinicalRecord_doctorId_signedAt_idx" ON "ClinicalRecord"("doctorId", "signedAt");
CREATE INDEX "InPersonEncounter_attendingDoctorId_status_idx" ON "InPersonEncounter"("attendingDoctorId", "status");

ALTER TABLE "InPersonEncounter" ADD CONSTRAINT "InPersonEncounter_attendingDoctorId_fkey"
  FOREIGN KEY ("attendingDoctorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ClinicalRecord" ADD CONSTRAINT "ClinicalRecord_encounterId_fkey"
  FOREIGN KEY ("encounterId") REFERENCES "InPersonEncounter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ClinicalRecord" ADD CONSTRAINT "ClinicalRecord_appointmentId_fkey"
  FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ClinicalRecord" ADD CONSTRAINT "ClinicalRecord_doctorId_fkey"
  FOREIGN KEY ("doctorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
