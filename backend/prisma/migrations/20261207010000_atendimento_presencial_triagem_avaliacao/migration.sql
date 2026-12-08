CREATE TYPE "EncounterServiceType" AS ENUM ('CONSULTATION', 'VACCINATION', 'OTHER');
CREATE TYPE "EncounterStatus" AS ENUM ('WAITING', 'TRIAGE_PENDING', 'TRIAGE_IN_PROGRESS', 'RETURNED_TO_RECEPTION', 'WAITING_FOR_SERVICE', 'IN_SERVICE', 'COMPLETED', 'NO_SHOW', 'CANCELLED');
CREATE TYPE "TriageDecision" AS ENUM ('PENDING', 'REQUIRED', 'WAIVED');
CREATE TYPE "TriageRecordStatus" AS ENUM ('DRAFT', 'COMPLETED');
CREATE TYPE "AddressVerificationStatus" AS ENUM ('CONFIRMED', 'PENDING_REVIEW');
CREATE TYPE "ReviewModerationStatus" AS ENUM ('PENDING', 'PUBLISHED', 'REJECTED');
CREATE TYPE "AddressChangeStatus" AS ENUM ('PENDING', 'CONFIRMED', 'REJECTED');

CREATE TABLE "PatientRecord" (
  "id" TEXT NOT NULL,
  "portalUserId" TEXT,
  "name" TEXT NOT NULL,
  "cpfLookupHash" TEXT,
  "cpfLast4" TEXT,
  "susLookupHash" TEXT,
  "susLast4" TEXT,
  "phone" TEXT,
  "birthDate" DATE,
  "addressLine" TEXT,
  "addressNumber" TEXT,
  "addressComplement" TEXT,
  "neighborhood" TEXT,
  "municipality" TEXT,
  "postalCode" TEXT,
  "addressStatus" "AddressVerificationStatus" NOT NULL DEFAULT 'CONFIRMED',
  "addressChangeRequestedAt" TIMESTAMP(3),
  "addressConfirmedAt" TIMESTAMP(3),
  "addressConfirmedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PatientRecord_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "InPersonEncounter" (
  "id" TEXT NOT NULL,
  "patientRecordId" TEXT NOT NULL,
  "healthUnitId" TEXT NOT NULL,
  "serviceType" "EncounterServiceType" NOT NULL,
  "status" "EncounterStatus" NOT NULL DEFAULT 'WAITING',
  "triageDecision" "TriageDecision" NOT NULL DEFAULT 'PENDING',
  "reason" VARCHAR(1000) NOT NULL,
  "arrivalAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "checkedInById" TEXT NOT NULL,
  "completedAt" TIMESTAMP(3),
  "completedById" TEXT,
  "noShowAt" TIMESTAMP(3),
  "cancelledAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "InPersonEncounter_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TriageRecord" (
  "id" TEXT NOT NULL,
  "encounterId" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "status" "TriageRecordStatus" NOT NULL DEFAULT 'DRAFT',
  "symptoms" VARCHAR(1000),
  "notes" VARCHAR(2000),
  "systolicBp" INTEGER,
  "diastolicBp" INTEGER,
  "temperatureC" DOUBLE PRECISION,
  "weightKg" DOUBLE PRECISION,
  "heightCm" DOUBLE PRECISION,
  "recordedById" TEXT NOT NULL,
  "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMP(3),
  CONSTRAINT "TriageRecord_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "EncounterEvent" (
  "id" TEXT NOT NULL,
  "encounterId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "eventType" VARCHAR(60) NOT NULL,
  "note" VARCHAR(500),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "EncounterEvent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PatientReview" (
  "id" TEXT NOT NULL,
  "encounterId" TEXT NOT NULL,
  "patientRecordId" TEXT NOT NULL,
  "healthUnitId" TEXT NOT NULL,
  "rating" INTEGER NOT NULL,
  "comment" VARCHAR(1000),
  "moderationStatus" "ReviewModerationStatus" NOT NULL DEFAULT 'PENDING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "moderatedAt" TIMESTAMP(3),
  "moderatedById" TEXT,
  CONSTRAINT "PatientReview_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PatientReview_rating_check" CHECK ("rating" >= 1 AND "rating" <= 5)
);


CREATE TABLE "PatientAddressChange" (
  "id" TEXT NOT NULL,
  "patientRecordId" TEXT NOT NULL,
  "requestedById" TEXT NOT NULL,
  "reviewedById" TEXT,
  "previousAddressLine" TEXT,
  "previousAddressNumber" TEXT,
  "previousAddressComplement" TEXT,
  "previousNeighborhood" TEXT,
  "previousMunicipality" TEXT,
  "previousPostalCode" TEXT,
  "proposedAddressLine" TEXT NOT NULL,
  "proposedAddressNumber" TEXT,
  "proposedAddressComplement" TEXT,
  "proposedNeighborhood" TEXT NOT NULL,
  "proposedMunicipality" TEXT NOT NULL,
  "proposedPostalCode" TEXT,
  "status" "AddressChangeStatus" NOT NULL DEFAULT 'PENDING',
  "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reviewedAt" TIMESTAMP(3),
  CONSTRAINT "PatientAddressChange_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "PatientAddressChange_patientRecordId_status_requestedAt_idx" ON "PatientAddressChange"("patientRecordId","status","requestedAt");
CREATE INDEX "PatientAddressChange_requestedById_requestedAt_idx" ON "PatientAddressChange"("requestedById","requestedAt");

CREATE UNIQUE INDEX "PatientRecord_portalUserId_key" ON "PatientRecord"("portalUserId");
CREATE UNIQUE INDEX "PatientRecord_cpfLookupHash_key" ON "PatientRecord"("cpfLookupHash");
CREATE UNIQUE INDEX "PatientRecord_susLookupHash_key" ON "PatientRecord"("susLookupHash");
CREATE INDEX "PatientRecord_name_idx" ON "PatientRecord"("name");
CREATE INDEX "PatientRecord_municipality_neighborhood_idx" ON "PatientRecord"("municipality", "neighborhood");
CREATE INDEX "InPersonEncounter_healthUnitId_status_arrivalAt_idx" ON "InPersonEncounter"("healthUnitId", "status", "arrivalAt");
CREATE INDEX "InPersonEncounter_patientRecordId_createdAt_idx" ON "InPersonEncounter"("patientRecordId", "createdAt");
CREATE INDEX "InPersonEncounter_checkedInById_arrivalAt_idx" ON "InPersonEncounter"("checkedInById", "arrivalAt");
CREATE UNIQUE INDEX "TriageRecord_encounterId_version_key" ON "TriageRecord"("encounterId", "version");
CREATE INDEX "TriageRecord_encounterId_recordedAt_idx" ON "TriageRecord"("encounterId", "recordedAt");
CREATE INDEX "TriageRecord_recordedById_recordedAt_idx" ON "TriageRecord"("recordedById", "recordedAt");
CREATE INDEX "EncounterEvent_encounterId_createdAt_idx" ON "EncounterEvent"("encounterId", "createdAt");
CREATE INDEX "EncounterEvent_actorId_createdAt_idx" ON "EncounterEvent"("actorId", "createdAt");
CREATE UNIQUE INDEX "PatientReview_encounterId_key" ON "PatientReview"("encounterId");
CREATE INDEX "PatientReview_healthUnitId_moderationStatus_createdAt_idx" ON "PatientReview"("healthUnitId", "moderationStatus", "createdAt");
CREATE INDEX "PatientReview_patientRecordId_createdAt_idx" ON "PatientReview"("patientRecordId", "createdAt");

ALTER TABLE "PatientRecord" ADD CONSTRAINT "PatientRecord_portalUserId_fkey" FOREIGN KEY ("portalUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PatientRecord" ADD CONSTRAINT "PatientRecord_addressConfirmedById_fkey" FOREIGN KEY ("addressConfirmedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "InPersonEncounter" ADD CONSTRAINT "InPersonEncounter_patientRecordId_fkey" FOREIGN KEY ("patientRecordId") REFERENCES "PatientRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InPersonEncounter" ADD CONSTRAINT "InPersonEncounter_healthUnitId_fkey" FOREIGN KEY ("healthUnitId") REFERENCES "HealthUnit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InPersonEncounter" ADD CONSTRAINT "InPersonEncounter_checkedInById_fkey" FOREIGN KEY ("checkedInById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InPersonEncounter" ADD CONSTRAINT "InPersonEncounter_completedById_fkey" FOREIGN KEY ("completedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TriageRecord" ADD CONSTRAINT "TriageRecord_encounterId_fkey" FOREIGN KEY ("encounterId") REFERENCES "InPersonEncounter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TriageRecord" ADD CONSTRAINT "TriageRecord_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "EncounterEvent" ADD CONSTRAINT "EncounterEvent_encounterId_fkey" FOREIGN KEY ("encounterId") REFERENCES "InPersonEncounter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "EncounterEvent" ADD CONSTRAINT "EncounterEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PatientReview" ADD CONSTRAINT "PatientReview_encounterId_fkey" FOREIGN KEY ("encounterId") REFERENCES "InPersonEncounter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PatientReview" ADD CONSTRAINT "PatientReview_patientRecordId_fkey" FOREIGN KEY ("patientRecordId") REFERENCES "PatientRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PatientReview" ADD CONSTRAINT "PatientReview_healthUnitId_fkey" FOREIGN KEY ("healthUnitId") REFERENCES "HealthUnit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PatientReview" ADD CONSTRAINT "PatientReview_moderatedById_fkey" FOREIGN KEY ("moderatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "PatientAddressChange" ADD CONSTRAINT "PatientAddressChange_patientRecordId_fkey" FOREIGN KEY ("patientRecordId") REFERENCES "PatientRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PatientAddressChange" ADD CONSTRAINT "PatientAddressChange_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PatientAddressChange" ADD CONSTRAINT "PatientAddressChange_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
