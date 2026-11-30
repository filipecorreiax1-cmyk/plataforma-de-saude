const test = require("node:test");
const assert = require("node:assert/strict");
const { isUnitOpenForDate, isUnitOpenForSchedule } = require("./unit-operating-calendar");

function database({ municipality = "Itamarandiba", closure = null, hours = null } = {}) {
  return {
    healthUnit: { findUnique: async () => ({ municipality }) },
    healthUnitClosure: { findFirst: async () => closure },
    healthUnitOperatingHour: { findFirst: async () => hours }
  };
}

test("permite período quando a unidade está aberta e dentro do horário configurado", async () => {
  const db = database({ hours: { startsAtTime: "07:00", endsAtTime: "11:30" } });
  assert.equal(await isUnitOpenForDate(db, "unit-1", "2026-11-30", "MORNING"), true);
  assert.equal(await isUnitOpenForSchedule(db, "unit-1", "2026-11-30", "MORNING", new Date("2026-11-30T10:00:00-03:00"), new Date("2026-11-30T11:00:00-03:00")), true);
});

test("bloqueia horário que ultrapassa o funcionamento específico da unidade", async () => {
  const db = database({ hours: { startsAtTime: "07:00", endsAtTime: "11:30" } });
  assert.equal(await isUnitOpenForSchedule(db, "unit-1", "2026-11-30", "MORNING", new Date("2026-11-30T10:00:00-03:00"), new Date("2026-11-30T12:00:00-03:00")), false);
});

test("bloqueia unidade sem expediente configurado", async () => {
  const db = database();
  assert.equal(await isUnitOpenForDate(db, "unit-1", "2026-11-30", "MORNING"), false);
});

test("bloqueia fechamento nacional, municipal ou específico", async () => {
  const db = database({ closure: { id: "closed-1", reason: "Feriado municipal" }, hours: { startsAtTime: "06:00", endsAtTime: "12:00" } });
  assert.equal(await isUnitOpenForDate(db, "unit-1", "2026-11-30", "MORNING"), false);
});

test("permite sábado e domingo somente quando o expediente estiver configurado", async () => {
  const db = database({ hours: { startsAtTime: "06:00", endsAtTime: "12:00" } });
  assert.equal(await isUnitOpenForDate(db, "unit-1", "2026-11-28", "MORNING"), true);
  assert.equal(await isUnitOpenForDate(db, "unit-1", "2026-11-29", "MORNING"), true);
  assert.equal(await isUnitOpenForDate(database(), "unit-1", "2026-11-29", "MORNING"), false);
});
