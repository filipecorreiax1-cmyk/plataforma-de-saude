const test = require("node:test");
const assert = require("node:assert/strict");
const {
  saoPauloDate,
  isOperatingDate,
  isAllowedPeriod,
  isAllowedOperatingSchedule,
  isWithinPeriodTimes,
  isWithinAllowedHours,
  nextOperatingDates
} = require("./operating-calendar");

test("usa a data local de São Paulo, inclusive perto da virada UTC", () => {
  assert.equal(saoPauloDate(new Date("2026-11-29T01:30:00.000Z")), "2026-11-28");
});

test("bloqueia sábado e domingo e aceita dias úteis", () => {
  assert.equal(isOperatingDate("2026-11-28"), false);
  assert.equal(isOperatingDate("2026-11-29"), false);
  assert.equal(isOperatingDate("2026-11-30"), true);
  assert.equal(isOperatingDate("2026-12-01"), true);
});

test("rejeita datas inexistentes ou malformadas", () => {
  assert.equal(isOperatingDate("2026-02-30"), false);
  assert.equal(isOperatingDate("30/11/2026"), false);
});

test("permite somente manhã e tarde", () => {
  assert.equal(isAllowedPeriod("MORNING"), true);
  assert.equal(isAllowedPeriod("AFTERNOON"), true);
  assert.equal(isAllowedPeriod("EVENING"), false);
  assert.equal(isAllowedPeriod("NIGHT"), false);
});

test("valida conjuntamente dia e período", () => {
  assert.equal(isAllowedOperatingSchedule("2026-11-30", "MORNING"), true);
  assert.equal(isAllowedOperatingSchedule("2026-11-29", "MORNING"), false);
  assert.equal(isAllowedOperatingSchedule("2026-11-30", "EVENING"), false);
});

test("sexta-feira mostra sexta e a próxima segunda", () => {
  assert.deepEqual(nextOperatingDates(new Date("2026-11-27T15:00:00.000Z")), ["2026-11-27", "2026-11-30"]);
});

test("sábado e domingo avançam para segunda e terça", () => {
  assert.deepEqual(nextOperatingDates(new Date("2026-11-28T15:00:00.000Z")), ["2026-11-30", "2026-12-01"]);
  assert.deepEqual(nextOperatingDates(new Date("2026-11-29T15:00:00.000Z")), ["2026-11-30", "2026-12-01"]);
});

test("mantém manhã entre 06h e 12h e tarde entre 12h e 18h", () => {
  assert.equal(isWithinPeriodTimes("MORNING", "07:00", "12:00"), true);
  assert.equal(isWithinPeriodTimes("MORNING", "11:00", "13:00"), false);
  assert.equal(isWithinPeriodTimes("AFTERNOON", "12:00", "17:00"), true);
  assert.equal(isWithinPeriodTimes("AFTERNOON", "17:00", "19:00"), false);
  assert.equal(isWithinPeriodTimes("EVENING", "19:00", "21:00"), false);
});

test("horários avulsos legados também não podem cair à noite", () => {
  assert.equal(isWithinAllowedHours(new Date("2026-11-30T11:00:00Z")), true);
  assert.equal(isWithinAllowedHours(new Date("2026-11-30T22:00:00Z")), false);
});
