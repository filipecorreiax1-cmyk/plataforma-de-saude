-- Propostas de atendimento com reserva temporária e confirmação explícita do cidadão.
ALTER TYPE "ServiceRequestStatus" ADD VALUE 'PROPOSAL_SENT';
ALTER TYPE "ServiceRequestStatus" ADD VALUE 'CONFIRMED';
ALTER TYPE "ServiceRequestStatus" ADD VALUE 'CANCELLED';
ALTER TYPE "ServiceRequestStatus" ADD VALUE 'EXPIRED';
ALTER TYPE "ServiceRequestStatus" ADD VALUE 'COMPLETED';

ALTER TABLE "ServiceRequest"
  ADD COLUMN "proposedDoctorId" TEXT,
  ADD COLUMN "proposedPeriodScheduleId" TEXT,
  ADD COLUMN "proposedStartsAt" TIMESTAMP(3),
  ADD COLUMN "proposalSentAt" TIMESTAMP(3),
  ADD COLUMN "responseDeadlineAt" TIMESTAMP(3),
  ADD COLUMN "appointmentId" TEXT,
  ADD COLUMN "cancellationReason" VARCHAR(240);

CREATE UNIQUE INDEX "ServiceRequest_appointmentId_key" ON "ServiceRequest"("appointmentId");
CREATE INDEX "ServiceRequest_proposedPeriodScheduleId_status_responseDeadlineAt_idx"
  ON "ServiceRequest"("proposedPeriodScheduleId", "status", "responseDeadlineAt");
CREATE INDEX "ServiceRequest_proposedDoctorId_idx" ON "ServiceRequest"("proposedDoctorId");

ALTER TABLE "ServiceRequest" ADD CONSTRAINT "ServiceRequest_proposedDoctorId_fkey"
  FOREIGN KEY ("proposedDoctorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ServiceRequest" ADD CONSTRAINT "ServiceRequest_proposedPeriodScheduleId_fkey"
  FOREIGN KEY ("proposedPeriodScheduleId") REFERENCES "DoctorPeriodSchedule"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ServiceRequest" ADD CONSTRAINT "ServiceRequest_appointmentId_fkey"
  FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
