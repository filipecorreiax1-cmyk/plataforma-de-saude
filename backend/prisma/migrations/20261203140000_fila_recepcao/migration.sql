CREATE TYPE "ReceptionStatus" AS ENUM ('WAITING', 'CALLED');

CREATE TABLE "ReceptionCheckIn" (
 "id" TEXT NOT NULL,
 "appointmentId" TEXT NOT NULL,
 "healthUnitId" TEXT NOT NULL,
 "serviceDate" DATE NOT NULL,
 "queueNumber" INTEGER NOT NULL,
 "status" "ReceptionStatus" NOT NULL DEFAULT 'WAITING',
 "checkedInAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "checkedInById" TEXT NOT NULL,
 CONSTRAINT "ReceptionCheckIn_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ReceptionCheckIn_appointmentId_key" ON "ReceptionCheckIn"("appointmentId");
CREATE UNIQUE INDEX "ReceptionCheckIn_healthUnitId_serviceDate_queueNumber_key" ON "ReceptionCheckIn"("healthUnitId", "serviceDate", "queueNumber");
CREATE INDEX "ReceptionCheckIn_healthUnitId_serviceDate_status_idx" ON "ReceptionCheckIn"("healthUnitId", "serviceDate", "status");
ALTER TABLE "ReceptionCheckIn" ADD CONSTRAINT "ReceptionCheckIn_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReceptionCheckIn" ADD CONSTRAINT "ReceptionCheckIn_healthUnitId_fkey" FOREIGN KEY ("healthUnitId") REFERENCES "HealthUnit"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReceptionCheckIn" ADD CONSTRAINT "ReceptionCheckIn_checkedInById_fkey" FOREIGN KEY ("checkedInById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
