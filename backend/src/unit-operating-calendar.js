const {
  isAllowedOperatingSchedule,
  localTime
} = require("./operating-calendar");

function weekdayOf(date) {
  if (typeof date !== "string" || !/^\\d{4}-\\d{2}-\\d{2}$/.test(date)) return null;
  const parsed = new Date(date + "T00:00:00.000Z");
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) return null;
  const weekday = parsed.getUTCDay();
  return weekday >= 1 && weekday <= 5 ? weekday : null;
}

async function unitClosure(db, unitId, date) {
  const unit = await db.healthUnit.findUnique({
    where: { id: unitId },
    select: { municipality: true }
  });
  if (!unit) return { reason: "Unidade não encontrada." };
  return db.healthUnitClosure.findFirst({
    where: {
      date: new Date(date + "T00:00:00.000Z"),
      OR: [
        { healthUnitId: unitId },
        { municipality: unit.municipality },
        { healthUnitId: null, municipality: null }
      ]
    },
    select: { id: true, reason: true }
  });
}

async function unitOperatingHour(db, unitId, date, period) {
  const weekday = weekdayOf(date);
  if (!weekday) return null;
  return db.healthUnitOperatingHour.findFirst({
    where: { healthUnitId: unitId, weekday, period, active: true },
    select: { startsAtTime: true, endsAtTime: true }
  });
}

async function isUnitOpenForDate(db, unitId, date, period) {
  if (!isAllowedOperatingSchedule(date, period)) return false;
  const [closure, hours] = await Promise.all([
    unitClosure(db, unitId, date),
    unitOperatingHour(db, unitId, date, period)
  ]);
  return !closure && Boolean(hours);
}

async function isUnitOpenForSchedule(db, unitId, date, period, startsAt, endsAt) {
  if (!isAllowedOperatingSchedule(date, period)) return false;
  if (localTime(startsAt) >= localTime(endsAt)) return false;
  const [closure, hours] = await Promise.all([
    unitClosure(db, unitId, date),
    unitOperatingHour(db, unitId, date, period)
  ]);
  if (closure || !hours) return false;
  const start = localTime(startsAt);
  const end = localTime(endsAt);
  return start >= hours.startsAtTime && end <= hours.endsAtTime;
}

module.exports = {
  weekdayOf,
  unitClosure,
  unitOperatingHour,
  isUnitOpenForDate,
  isUnitOpenForSchedule
};
