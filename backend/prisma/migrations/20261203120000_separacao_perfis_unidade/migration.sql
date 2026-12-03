-- Add independent operational roles without changing existing users.
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'RECEPTIONIST';
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'PHARMACIST';
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'COORDINATOR';

-- General staff-to-unit assignment. Existing doctor assignments remain intact.
CREATE TABLE "HealthUnitStaff" (
    "id" TEXT NOT NULL,
    "healthUnitId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "HealthUnitStaff_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "HealthUnitStaff_healthUnitId_userId_key"
    ON "HealthUnitStaff"("healthUnitId", "userId");
CREATE INDEX "HealthUnitStaff_userId_idx" ON "HealthUnitStaff"("userId");
CREATE INDEX "HealthUnitStaff_healthUnitId_idx" ON "HealthUnitStaff"("healthUnitId");

ALTER TABLE "HealthUnitStaff"
    ADD CONSTRAINT "HealthUnitStaff_healthUnitId_fkey"
    FOREIGN KEY ("healthUnitId") REFERENCES "HealthUnit"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HealthUnitStaff"
    ADD CONSTRAINT "HealthUnitStaff_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
