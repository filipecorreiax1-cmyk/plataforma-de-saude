const { saoPauloDate } = require("./operating-calendar");

function weekdayOf(date) {
  return new Date(date + "T00:00:00.000Z").getUTCDay();
}

function atSaoPauloNoon(date) {
  return new Date(date + "T12:00:00-03:00");
}

// A proposta enviada durante o expediente vence ao meio-dia do dia seguinte,
// mesmo quando esse dia for sábado, domingo ou feriado. O cidadão responde online.
async function nextUnitResponseDeadline(db, unitId, sentAt = new Date()) {
  const unit = await db.healthUnit.findFirst({
    where: { id: unitId, active: true },
    select: { id: true }
  });
  if (!unit) throw new Error("Unidade não encontrada ou inativa.");
  const nextDate = new Date(saoPauloDate(sentAt) + "T00:00:00.000Z");
  nextDate.setUTCDate(nextDate.getUTCDate() + 1);
  return atSaoPauloNoon(nextDate.toISOString().slice(0, 10));
}

module.exports = { weekdayOf, atSaoPauloNoon, nextUnitResponseDeadline };
