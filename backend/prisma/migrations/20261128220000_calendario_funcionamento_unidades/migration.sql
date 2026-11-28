CREATE TABLE "HealthUnitOperatingHour" (
  "id" TEXT NOT NULL,
  "healthUnitId" TEXT NOT NULL,
  "weekday" INTEGER NOT NULL,
  "period" TEXT NOT NULL,
  "startsAtTime" TEXT NOT NULL,
  "endsAtTime" TEXT NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "HealthUnitOperatingHour_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "HealthUnitOperatingHour_weekday_check" CHECK ("weekday" BETWEEN 1 AND 5),
  CONSTRAINT "HealthUnitOperatingHour_period_check" CHECK ("period" IN ('MORNING','AFTERNOON')),
  CONSTRAINT "HealthUnitOperatingHour_time_check" CHECK (
    "startsAtTime" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    AND "endsAtTime" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    AND "endsAtTime" > "startsAtTime"
    AND (("period" = 'MORNING' AND "startsAtTime" >= '06:00' AND "endsAtTime" <= '12:00')
      OR ("period" = 'AFTERNOON' AND "startsAtTime" >= '12:00' AND "endsAtTime" <= '18:00'))
  )
);
CREATE UNIQUE INDEX "HealthUnitOperatingHour_healthUnitId_weekday_period_key"
  ON "HealthUnitOperatingHour"("healthUnitId","weekday","period");
CREATE INDEX "HealthUnitOperatingHour_healthUnitId_weekday_active_idx"
  ON "HealthUnitOperatingHour"("healthUnitId","weekday","active");
ALTER TABLE "HealthUnitOperatingHour" ADD CONSTRAINT "HealthUnitOperatingHour_healthUnitId_fkey"
  FOREIGN KEY ("healthUnitId") REFERENCES "HealthUnit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Existing units retain service availability under the current weekday policy.
-- Administrators can narrow these default hours to each unit's actual schedule.
INSERT INTO "HealthUnitOperatingHour"
  ("id","healthUnitId","weekday","period","startsAtTime","endsAtTime","active","updatedAt")
SELECT gen_random_uuid()::text, u."id", day_number, period_name, start_time, end_time, true, CURRENT_TIMESTAMP
FROM "HealthUnit" u
CROSS JOIN generate_series(1,5) AS day_number
CROSS JOIN (VALUES
  ('MORNING','06:00','12:00'),
  ('AFTERNOON','12:00','18:00')
) AS periods(period_name,start_time,end_time);

CREATE TABLE "HealthUnitClosure" (
  "id" TEXT NOT NULL,
  "healthUnitId" TEXT,
  "municipality" TEXT,
  "date" DATE NOT NULL,
  "reason" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "HealthUnitClosure_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "HealthUnitClosure_reason_check" CHECK (length(btrim("reason")) BETWEEN 3 AND 240),
  CONSTRAINT "HealthUnitClosure_scope_check" CHECK (num_nonnulls("healthUnitId","municipality") <= 1)
);
CREATE INDEX "HealthUnitClosure_date_healthUnitId_idx"
  ON "HealthUnitClosure"("date","healthUnitId");
CREATE UNIQUE INDEX "HealthUnitClosure_global_date_key"
  ON "HealthUnitClosure"("date") WHERE "healthUnitId" IS NULL AND "municipality" IS NULL;
CREATE UNIQUE INDEX "HealthUnitClosure_municipality_date_key" ON "HealthUnitClosure"("municipality","date") WHERE "municipality" IS NOT NULL;
CREATE UNIQUE INDEX "HealthUnitClosure_unit_date_key"
  ON "HealthUnitClosure"("healthUnitId","date") WHERE "healthUnitId" IS NOT NULL;
ALTER TABLE "HealthUnitClosure" ADD CONSTRAINT "HealthUnitClosure_healthUnitId_fkey"
  FOREIGN KEY ("healthUnitId") REFERENCES "HealthUnit"("id") ON DELETE CASCADE ON UPDATE CASCADE;
