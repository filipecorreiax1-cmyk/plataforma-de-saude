CREATE TABLE "Dwelling" (
  "id" TEXT NOT NULL,
  "microAreaId" TEXT NOT NULL,
  "addressLine" TEXT NOT NULL,
  "neighborhood" TEXT,
  "referencePoint" TEXT,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Dwelling_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "Household" (
  "id" TEXT NOT NULL,
  "dwellingId" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Household_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "HouseholdMember" (
  "id" TEXT NOT NULL,
  "householdId" TEXT NOT NULL,
  "patientId" TEXT NOT NULL,
  "relationship" TEXT,
  "isHead" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "HouseholdMember_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "ACSVisit" (
  "id" TEXT NOT NULL,
  "microAreaId" TEXT NOT NULL,
  "dwellingId" TEXT NOT NULL,
  "householdId" TEXT,
  "acsId" TEXT NOT NULL,
  "visitedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "status" TEXT NOT NULL,
  "notes" VARCHAR(500),
  "followUpRequired" BOOLEAN NOT NULL DEFAULT false,
  "followUpAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ACSVisit_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Dwelling_microAreaId_status_idx" ON "Dwelling"("microAreaId","status");
CREATE INDEX "Household_dwellingId_status_idx" ON "Household"("dwellingId","status");
CREATE UNIQUE INDEX "HouseholdMember_householdId_patientId_key" ON "HouseholdMember"("householdId","patientId");
CREATE INDEX "HouseholdMember_patientId_idx" ON "HouseholdMember"("patientId");
CREATE INDEX "ACSVisit_acsId_visitedAt_idx" ON "ACSVisit"("acsId","visitedAt");
CREATE INDEX "ACSVisit_microAreaId_visitedAt_idx" ON "ACSVisit"("microAreaId","visitedAt");
CREATE INDEX "ACSVisit_dwellingId_visitedAt_idx" ON "ACSVisit"("dwellingId","visitedAt");
ALTER TABLE "Dwelling" ADD CONSTRAINT "Dwelling_microAreaId_fkey" FOREIGN KEY ("microAreaId") REFERENCES "MicroArea"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Household" ADD CONSTRAINT "Household_dwellingId_fkey" FOREIGN KEY ("dwellingId") REFERENCES "Dwelling"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "HouseholdMember" ADD CONSTRAINT "HouseholdMember_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "HouseholdMember" ADD CONSTRAINT "HouseholdMember_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ACSVisit" ADD CONSTRAINT "ACSVisit_microAreaId_fkey" FOREIGN KEY ("microAreaId") REFERENCES "MicroArea"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ACSVisit" ADD CONSTRAINT "ACSVisit_dwellingId_fkey" FOREIGN KEY ("dwellingId") REFERENCES "Dwelling"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ACSVisit" ADD CONSTRAINT "ACSVisit_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ACSVisit" ADD CONSTRAINT "ACSVisit_acsId_fkey" FOREIGN KEY ("acsId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;