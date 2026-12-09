ALTER TABLE "MedicationReservation" ADD COLUMN "confirmedDocuments" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
