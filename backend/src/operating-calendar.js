const TIME_ZONE = "America/Sao_Paulo";
const ALLOWED_PERIODS = new Set(["MORNING", "AFTERNOON"]);

function saoPauloDate(value = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(value);
  const fields = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${fields.year}-${fields.month}-${fields.day}`;
}

function isOperatingDate(date) {
  if (typeof date !== "string" || !/^\\d{4}-\\d{2}-\\d{2}$/.test(date)) return false;
  const parsed = new Date(date + "T00:00:00.000Z");
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) return false;
  const weekday = parsed.getUTCDay();
  return weekday >= 1 && weekday <= 5;
}

function isAllowedPeriod(period) {
  return ALLOWED_PERIODS.has(period);
}

function isAllowedOperatingSchedule(date, period) {
  return isOperatingDate(date) && isAllowedPeriod(period);
}

function nextOperatingDates(value = new Date(), count = 2) {
  if (!Number.isInteger(count) || count < 1 || count > 10) {
    throw new RangeError("A quantidade de dias úteis deve estar entre 1 e 10.");
  }
  const first = new Date(saoPauloDate(value) + "T00:00:00.000Z");
  const dates = [];
  for (let offset = 0; dates.length < count && offset < 21; offset++) {
    const candidate = new Date(first);
    candidate.setUTCDate(first.getUTCDate() + offset);
    const date = candidate.toISOString().slice(0, 10);
    if (isOperatingDate(date)) dates.push(date);
  }
  if (dates.length !== count) throw new Error("Não foi possível calcular os próximos dias úteis.");
  return dates;
}

module.exports = {
  TIME_ZONE,
  ALLOWED_PERIODS,
  saoPauloDate,
  isOperatingDate,
  isAllowedPeriod,
  isAllowedOperatingSchedule,
  nextOperatingDates
};
