const { saoPauloDate, localTime } = require("./operating-calendar");

function weekdayOf(date) {
  return new Date(date + "T00:00:00.000Z").getUTCDay();
}

function atSaoPauloNoon(date) {
  return new Date(date + "T12:00:00-03:00");
}

async function isUnitOpenAt(db, unitId, value = new Date()) {
  const date = saoPauloDate(value);
  const weekday = weekdayOf(date);
  const [unit, hours] = await Promise.all([
    db.healthUnit.findFirst({ where: { id: unitId, active: true }, select: { id: true, municipality: true } }),
    db.healthUnitOperatingHour.findMany({ where: { healthUnitId: unitId, weekday, active: true }, select: { period: true, startsAtTime: true, endsAtTime: true } })
  ]);
  if (!unit) return false;
  const closure = await db.healthUnitClosure.findFirst({
    where: {
      date: new Date(date + "T00:00:00.000Z"),
      OR: [{ healthUnitId: unitId }, { municipality: unit.municipality }, { healthUnitId: null, municipality: null }]
    },
    select: { id: true }
  });
  if (closure) return false;
  const time = localTime(value);
  return hours.some(hour => time >= hour.startsAtTime && time < hour.endsAtTime);
}

async function nextUnitResponseDeadline(db, unitId, sentAt = new Date()) {
  const unit = await db.healthUnit.findFirst({ where: { id: unitId, active: true }, select: { id: true, municipality: true } });
  if (!unit) throw new Error("Unidade não encontrada ou inativa.");
  const first = new Date(saoPauloDate(sentAt) + "T00:00:00.000Z");
  for (let offset = 1; offset <= 31; offset++) {
    const candidate = new Date(first);
    candidate.setUTCDate(candidate.getUTCDate() + offset);
    const date = candidate.toISOString().slice(0, 10);
    const weekday = candidate.getUTCDay();
    const [hours, closure] = await Promise.all([
      db.healthUnitOperatingHour.findMany({ where: { healthUnitId: unitId, weekday, active: true }, select: { id: true } }),
      db.healthUnitClosure.findFirst({
        where: {
          date: new Date(date + "T00:00:00.000Z"),
          OR: [{ healthUnitId: unitId }, { municipality: unit.municipality }, { healthUnitId: null, municipality: null }]
        },
        select: { id: true }
      })
    ]);
    if (hours.length && !closure) return atSaoPauloNoon(date);
  }
  throw new Error("Não foi possível localizar o próximo dia de funcionamento da unidade.");
}

module.exports = { isUnitOpenAt, nextUnitResponseDeadline, atSaoPauloNoon };
