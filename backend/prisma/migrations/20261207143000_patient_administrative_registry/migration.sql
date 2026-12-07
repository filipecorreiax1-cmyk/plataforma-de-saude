ALTER TABLE "User" ADD COLUMN "dateOfBirth" DATE;
ALTER TABLE "User" ADD COLUMN "referenceHealthUnitId" TEXT;
CREATE INDEX "User_referenceHealthUnitId_idx" ON "User"("referenceHealthUnitId");
ALTER TABLE "User" ADD CONSTRAINT "User_referenceHealthUnitId_fkey" FOREIGN KEY ("referenceHealthUnitId") REFERENCES "HealthUnit"("id") ON DELETE SET NULL ON UPDATE CASCADE;
