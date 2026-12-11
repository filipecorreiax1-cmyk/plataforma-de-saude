CREATE TABLE "RenameMedicationReference" (
  "id" TEXT NOT NULL,
  "sourceKey" VARCHAR(240) NOT NULL,
  "dcb" VARCHAR(240) NOT NULL,
  "concentration" VARCHAR(160) NOT NULL,
  "pharmaceuticalForm" VARCHAR(160) NOT NULL,
  "fundingComponent" VARCHAR(120) NOT NULL,
  "fundingGroup" VARCHAR(80),
  "annex" VARCHAR(40) NOT NULL,
  "atcCode" VARCHAR(40),
  "sourceEdition" VARCHAR(80) NOT NULL,
  "sourceReference" VARCHAR(500) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "RenameMedicationReference_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "RenameMedicationReference_sourceKey_key"
ON "RenameMedicationReference"("sourceKey");

CREATE INDEX "RenameMedicationReference_dcb_idx"
ON "RenameMedicationReference"("dcb");

CREATE INDEX "RenameMedicationReference_fundingComponent_fundingGroup_idx"
ON "RenameMedicationReference"("fundingComponent", "fundingGroup");

CREATE INDEX "RenameMedicationReference_annex_idx"
ON "RenameMedicationReference"("annex");
