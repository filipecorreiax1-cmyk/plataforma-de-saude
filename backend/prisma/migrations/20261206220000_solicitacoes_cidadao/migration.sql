-- Solicitações de atendimento do cidadão, separadas de agendamentos e fila.
CREATE TYPE "ServiceRequestCategory" AS ENUM ('CONSULTATION', 'VACCINATION', 'GUIDANCE');
CREATE TYPE "ServiceRequestStatus" AS ENUM ('RECEIVED', 'IN_REVIEW', 'AWAITING_PATIENT', 'REFERRED', 'RESOLVED', 'CLOSED');

CREATE TABLE "ServiceRequest" (
  "id" TEXT NOT NULL,
  "patientId" TEXT NOT NULL,
  "healthUnitId" TEXT NOT NULL,
  "category" "ServiceRequestCategory" NOT NULL,
  "description" VARCHAR(1000) NOT NULL,
  "status" "ServiceRequestStatus" NOT NULL DEFAULT 'RECEIVED',
  "orientation" VARCHAR(1000),
  "handledById" TEXT,
  "handledAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ServiceRequest_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ServiceRequest_patientId_createdAt_idx" ON "ServiceRequest"("patientId", "createdAt");
CREATE INDEX "ServiceRequest_healthUnitId_status_createdAt_idx" ON "ServiceRequest"("healthUnitId", "status", "createdAt");
CREATE INDEX "ServiceRequest_handledById_idx" ON "ServiceRequest"("handledById");

ALTER TABLE "ServiceRequest" ADD CONSTRAINT "ServiceRequest_patientId_fkey"
  FOREIGN KEY ("patientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ServiceRequest" ADD CONSTRAINT "ServiceRequest_healthUnitId_fkey"
  FOREIGN KEY ("healthUnitId") REFERENCES "HealthUnit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ServiceRequest" ADD CONSTRAINT "ServiceRequest_handledById_fkey"
  FOREIGN KEY ("handledById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
