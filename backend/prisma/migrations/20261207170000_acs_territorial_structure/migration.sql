ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'ACS';

CREATE TABLE "Territory" (
  "id" TEXT NOT NULL,
  "healthUnitId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Territory_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "MicroArea" (
  "id" TEXT NOT NULL,
  "territoryId" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "MicroArea_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "MicroAreaAssignment" (
  "id" TEXT NOT NULL,
  "microAreaId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "endedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MicroAreaAssignment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Territory_healthUnitId_name_key" ON "Territory"("healthUnitId", "name");
CREATE INDEX "Territory_healthUnitId_active_idx" ON "Territory"("healthUnitId", "active");
CREATE UNIQUE INDEX "MicroArea_territoryId_code_key" ON "MicroArea"("territoryId", "code");
CREATE INDEX "MicroArea_territoryId_active_idx" ON "MicroArea"("territoryId", "active");
CREATE INDEX "MicroAreaAssignment_userId_endedAt_idx" ON "MicroAreaAssignment"("userId", "endedAt");
CREATE INDEX "MicroAreaAssignment_microAreaId_endedAt_idx" ON "MicroAreaAssignment"("microAreaId", "endedAt");

ALTER TABLE "Territory" ADD CONSTRAINT "Territory_healthUnitId_fkey"
  FOREIGN KEY ("healthUnitId") REFERENCES "HealthUnit"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MicroArea" ADD CONSTRAINT "MicroArea_territoryId_fkey"
  FOREIGN KEY ("territoryId") REFERENCES "Territory"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MicroAreaAssignment" ADD CONSTRAINT "MicroAreaAssignment_microAreaId_fkey"
  FOREIGN KEY ("microAreaId") REFERENCES "MicroArea"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MicroAreaAssignment" ADD CONSTRAINT "MicroAreaAssignment_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
