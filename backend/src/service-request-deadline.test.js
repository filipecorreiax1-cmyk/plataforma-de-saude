const test = require("node:test");
const assert = require("node:assert/strict");
const { isUnitOpenAt, nextUnitResponseDeadline } = require("./service-request-deadline");

function database({ municipality = "Itamarandiba", hours = [], closures = [] } = {}) {
  return {
    healthUnit: { findFirst: async () => ({ id: "unit-1", municipality }) },
    healthUnitOperatingHour: {
      findMany: async ({ where }) => hours.filter(x => x.healthUnitId === where.healthUnitId && x.weekday === where.weekday && x.active !== false)
    },
    healthUnitClosure: {
      findFirst: async ({ where }) => closures.find(x =>
        x.date.toISOString().slice(0, 10) === where.date.toISOString().slice(0, 10) &&
        (x.healthUnitId === "unit-1" || x.municipality === municipality || (!x.healthUnitId && !x.municipality))
      ) || null
    }
  };
}

test("proposta só pode ser enviada durante o expediente ativo da unidade", async () => {
  const db = database({ hours: [{ healthUnitId: "unit-1", weekday: 1, active: true, startsAtTime: "07:00", endsAtTime: "12:00" }] });
  assert.equal(await isUnitOpenAt(db, "unit-1", new Date("2026-12-07T10:00:00-03:00")), true);
  assert.equal(await isUnitOpenAt(db, "unit-1", new Date("2026-12-07T13:00:00-03:00")), false);
});

test("prazo termina às 12h do próximo dia com expediente, pulando sábado e domingo", async () => {
  const hours = [1, 2, 3, 4, 5].map(weekday => ({ healthUnitId: "unit-1", weekday, active: true }));
  const deadline = await nextUnitResponseDeadline(database({ hours }), "unit-1", new Date("2026-12-11T15:00:00-03:00"));
  assert.equal(deadline.toISOString(), "2026-12-14T15:00:00.000Z");
});

test("prazo pula feriado e fechamento específico da unidade", async () => {
  const hours = [1, 2, 3, 4, 5].map(weekday => ({ healthUnitId: "unit-1", weekday, active: true }));
  const closures = [{ date: new Date("2026-12-07T00:00:00.000Z"), healthUnitId: "unit-1" }];
  const deadline = await nextUnitResponseDeadline(database({ hours, closures }), "unit-1", new Date("2026-12-04T16:00:00-03:00"));
  assert.equal(deadline.toISOString(), "2026-12-08T15:00:00.000Z");
});

test("sábado conta como dia de resposta quando a unidade tem expediente cadastrado", async () => {
  const hours = [{ healthUnitId: "unit-1", weekday: 6, active: true }];
  const deadline = await nextUnitResponseDeadline(database({ hours }), "unit-1", new Date("2026-12-04T16:00:00-03:00"));
  assert.equal(deadline.toISOString(), "2026-12-05T15:00:00.000Z");
});
