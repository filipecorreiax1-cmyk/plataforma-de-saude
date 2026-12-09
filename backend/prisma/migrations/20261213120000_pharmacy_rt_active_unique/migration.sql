-- Ensure each pharmacy location has at most one active technical-responsibility appointment.
CREATE UNIQUE INDEX "PharmacyTechnicalResponsibility_one_active_per_location"
ON "PharmacyTechnicalResponsibility" ("pharmacyLocationId")
WHERE "status" = 'ACTIVE';
