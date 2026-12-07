ALTER TABLE "ACSVisit" ADD COLUMN "followUpResolvedAt" TIMESTAMP(3);
CREATE INDEX "ACSVisit_microAreaId_followUpResolvedAt_idx" ON "ACSVisit"("microAreaId","followUpResolvedAt");
