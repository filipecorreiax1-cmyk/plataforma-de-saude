ALTER TABLE "HealthUnitOperatingHour"
  DROP CONSTRAINT "HealthUnitOperatingHour_weekday_check";

ALTER TABLE "HealthUnitOperatingHour"
  ADD CONSTRAINT "HealthUnitOperatingHour_weekday_check"
  CHECK ("weekday" BETWEEN 0 AND 6);
