-- Permissões granulares por local e designação formal de RT.
-- Migração aditiva: não modifica registros existentes.

CREATE TYPE "PharmacyPermissionType" AS ENUM (
 'COUNTER_INTAKE','DOCUMENT_VIEW','TECHNICAL_REVIEW','DISPENSE',
 'STOCK_RECEIVE','STOCK_TRANSFER_REQUEST','STOCK_TRANSFER_APPROVE',
 'STOCK_ADJUST_REQUEST','STOCK_ADJUST_APPROVE','INVENTORY_COUNT',
 'REPORT_VIEW','MANAGE_CATALOG','MANAGE_LOCAL_RULES'
);
CREATE TYPE "PharmacyTechnicalResponsibilityStatus" AS ENUM ('ACTIVE','ENDED','REVOKED');

CREATE TABLE "PharmacyStaffPermission" (
 "id" TEXT NOT NULL,
 "userId" TEXT NOT NULL,
 "pharmacyLocationId" TEXT NOT NULL,
 "permission" "PharmacyPermissionType" NOT NULL,
 "grantedById" TEXT NOT NULL,
 "validFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "validUntil" TIMESTAMP(3),
 "revokedAt" TIMESTAMP(3),
 "reason" VARCHAR(500) NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "PharmacyStaffPermission_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PharmacyTechnicalResponsibility" (
 "id" TEXT NOT NULL,
 "pharmacyLocationId" TEXT NOT NULL,
 "professionalUserId" TEXT NOT NULL,
 "registrationCouncil" VARCHAR(40) NOT NULL,
 "registrationNumber" VARCHAR(80) NOT NULL,
 "appointmentDocumentKey" TEXT,
 "validFrom" TIMESTAMP(3) NOT NULL,
 "validUntil" TIMESTAMP(3),
 "status" "PharmacyTechnicalResponsibilityStatus" NOT NULL DEFAULT 'ACTIVE',
 "appointedById" TEXT NOT NULL,
 "endedById" TEXT,
 "endedAt" TIMESTAMP(3),
 "endReason" VARCHAR(500),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "PharmacyTechnicalResponsibility_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PharmacyStaffPermission_userId_pharmacyLocationId_permission_revokedAt_idx"
 ON "PharmacyStaffPermission"("userId","pharmacyLocationId","permission","revokedAt");
CREATE INDEX "PharmacyStaffPermission_pharmacyLocationId_permission_validFrom_validUntil_idx"
 ON "PharmacyStaffPermission"("pharmacyLocationId","permission","validFrom","validUntil");
CREATE UNIQUE INDEX "PharmacyStaffPermission_active_unique"
 ON "PharmacyStaffPermission"("userId","pharmacyLocationId","permission") WHERE "revokedAt" IS NULL;

CREATE INDEX "PharmacyTechnicalResponsibility_pharmacyLocationId_status_validFrom_validUntil_idx"
 ON "PharmacyTechnicalResponsibility"("pharmacyLocationId","status","validFrom","validUntil");
CREATE INDEX "PharmacyTechnicalResponsibility_professionalUserId_status_idx"
 ON "PharmacyTechnicalResponsibility"("professionalUserId","status");
CREATE UNIQUE INDEX "PharmacyTechnicalResponsibility_one_active_per_location"
 ON "PharmacyTechnicalResponsibility"("pharmacyLocationId") WHERE "status" = 'ACTIVE';

ALTER TABLE "PharmacyStaffPermission" ADD CONSTRAINT "PharmacyStaffPermission_userId_fkey"
 FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PharmacyStaffPermission" ADD CONSTRAINT "PharmacyStaffPermission_pharmacyLocationId_fkey"
 FOREIGN KEY ("pharmacyLocationId") REFERENCES "PharmacyLocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PharmacyStaffPermission" ADD CONSTRAINT "PharmacyStaffPermission_grantedById_fkey"
 FOREIGN KEY ("grantedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PharmacyTechnicalResponsibility" ADD CONSTRAINT "PharmacyTechnicalResponsibility_pharmacyLocationId_fkey"
 FOREIGN KEY ("pharmacyLocationId") REFERENCES "PharmacyLocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PharmacyTechnicalResponsibility" ADD CONSTRAINT "PharmacyTechnicalResponsibility_professionalUserId_fkey"
 FOREIGN KEY ("professionalUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PharmacyTechnicalResponsibility" ADD CONSTRAINT "PharmacyTechnicalResponsibility_appointedById_fkey"
 FOREIGN KEY ("appointedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PharmacyTechnicalResponsibility" ADD CONSTRAINT "PharmacyTechnicalResponsibility_endedById_fkey"
 FOREIGN KEY ("endedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
