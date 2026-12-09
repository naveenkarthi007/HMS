const env = require('../config/env');

/** YYYY-MM-DD for "today" in the institutes' time zone (APP_TIMEZONE), not in UTC. */
function localToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: env.APP_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

const localParts = (d) =>
  Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: env.APP_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  );

/** 'YYYY-MM-DD HH:MM' of a moment in the institutes' time zone (APP_TIMEZONE); '' when missing or invalid. */
function localDateTime(value) {
  if (!value) return '';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const p = localParts(d);
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

/** Adds whole days to a YYYY-MM-DD date. */
function addDays(isoDate, days) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

module.exports = { localToday, localDateTime, addDays };
