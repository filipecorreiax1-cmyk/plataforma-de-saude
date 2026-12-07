const test = require("node:test");
const assert = require("node:assert/strict");
const { nextUnitResponseDeadline } = require("../backend/src/service-request-deadline");

function mockDb() {
  return {
    healthUnit: {
      findFirst: async () => ({ id: "unit-1" })
    }
  };
}

test("proposta enviada na sexta vence no sábado às 12h", async () => {
  const deadline = await nextUnitResponseDeadline(
    mockDb(),
    "unit-1",
    new Date("2026-12-11T14:30:00.000Z")
  );
  assert.equal(deadline.toISOString(), "2026-12-12T15:00:00.000Z");
});

test("proposta enviada no sábado vence no domingo às 12h", async () => {
  const deadline = await nextUnitResponseDeadline(
    mockDb(),
    "unit-1",
    new Date("2026-12-12T14:30:00.000Z")
  );
  assert.equal(deadline.toISOString(), "2026-12-13T15:00:00.000Z");
});

test("proposta enviada no último dia do mês vence no primeiro dia do mês seguinte", async () => {
  const deadline = await nextUnitResponseDeadline(
    mockDb(),
    "unit-1",
    new Date("2026-12-31T14:30:00.000Z")
  );
  assert.equal(deadline.toISOString(), "2027-01-01T15:00:00.000Z");
});

test("unidade inativa não recebe prazo de resposta", async () => {
  const db = { healthUnit: { findFirst: async () => null } };
  await assert.rejects(
    nextUnitResponseDeadline(db, "unit-1", new Date("2026-12-11T14:30:00.000Z")),
    /Unidade não encontrada ou inativa/
  );
});
