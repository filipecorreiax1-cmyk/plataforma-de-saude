-- Dados de referência e vigência da habilitação sanitária/administrativa do local.
-- Alteração aditiva; não modifica registros existentes.
ALTER TABLE "PharmacyLocation"
 ADD COLUMN "habilitationProtocol" VARCHAR(100),
 ADD COLUMN "habilitationAuthority" VARCHAR(160),
 ADD COLUMN "habilitationNotes" VARCHAR(500);
