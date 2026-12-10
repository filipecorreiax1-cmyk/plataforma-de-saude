-- Ensure each pharmacy location has at most one active technical-responsibility appointment.
-- IF NOT EXISTS safely handles a prior partial application when the existing index
-- has already been verified against this exact definition.
CREATE UNIQUE INDEX IF NOT EXISTS "PharmacyTechnicalResponsibility_one_active_per_location"
ON "PharmacyTechnicalResponsibility" ("pharmacyLocationId")
WHERE "status" = 'ACTIVE';

-- Re-run safe: the index definition is intentionally idempotent for isolated QA recovery.
