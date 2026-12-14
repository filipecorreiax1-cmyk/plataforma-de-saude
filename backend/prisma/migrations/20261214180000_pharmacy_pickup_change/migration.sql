ALTER TYPE "MedicationReservationStatus" ADD VALUE IF NOT EXISTS 'TRANSFERRING';
CREATE TYPE "PharmacyPickupChangeStatus" AS ENUM ('REQUESTED','APPROVED','IN_TRANSIT','PENDING','COMPLETED','REJECTED','CANCELLED');
CREATE TABLE "PharmacyPickupChange" (
  "id" TEXT NOT NULL,
  "reservationId" TEXT NOT NULL,
  "patientRecordId" TEXT NOT NULL,
  "sourceLocationId" TEXT NOT NULL,
  "destinationLocationId" TEXT NOT NULL,
  "status" "PharmacyPickupChangeStatus" NOT NULL DEFAULT 'REQUESTED',
  "requestNote" VARCHAR(500),
  "pendingReason" VARCHAR(1000),
  "transferId" TEXT,
  "reviewedById" TEXT,
  "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reviewedAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3),
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PharmacyPickupChange_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PharmacyPickupChange_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "MedicationReservation"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "PharmacyPickupChange_patientRecordId_fkey" FOREIGN KEY ("patientRecordId") REFERENCES "PatientRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "PharmacyPickupChange_sourceLocationId_fkey" FOREIGN KEY ("sourceLocationId") REFERENCES "PharmacyLocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "PharmacyPickupChange_destinationLocationId_fkey" FOREIGN KEY ("destinationLocationId") REFERENCES "PharmacyLocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "PharmacyPickupChange_transferId_fkey" FOREIGN KEY ("transferId") REFERENCES "StockTransfer"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "PharmacyPickupChange_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "PharmacyPickupChange_transferId_key" ON "PharmacyPickupChange"("transferId");
CREATE INDEX "PharmacyPickupChange_patientRecordId_status_requestedAt_idx" ON "PharmacyPickupChange"("patientRecordId","status","requestedAt");
CREATE INDEX "PharmacyPickupChange_sourceLocationId_status_requestedAt_idx" ON "PharmacyPickupChange"("sourceLocationId","status","requestedAt");
CREATE INDEX "PharmacyPickupChange_destinationLocationId_status_requestedAt_idx" ON "PharmacyPickupChange"("destinationLocationId","status","requestedAt");
CREATE INDEX "PharmacyPickupChange_reservationId_status_idx" ON "PharmacyPickupChange"("reservationId","status");
