/**
 * Security events (failed sign-ins, blocked requests, token theft, rate limits …).
 * Production: one JSON object per line on stdout, for log shipping / monitoring.
 * Development: one short readable line, e.g.
 *   [security] unknown endpoint · GET /hostel/api/v1/nope · 404 · ::1
 * Never pass passwords, tokens, cookies or secrets in `details`. Emails are masked.
 */
const env = require('../config/env');

function maskEmail(email) {
  if (typeof email !== 'string' || !email.includes('@')) return undefined;
  const [local, domain] = email.split('@');
  return `${local.slice(0, 1)}***@${domain}`;
}

function readableLine(entry) {
  const { event, method, path, status, code, userId, ip, ...rest } = entry;
  delete rest.type;
  delete rest.at;
  delete rest.requestId;
  const extras = Object.entries(rest)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([key, value]) => `${key}=${value}`);
  return [
    `[security] ${event.replace(/_/g, ' ')}`,
    method && path ? `${method} ${path}` : null,
    [status, code].filter(Boolean).join(' ') || null,
    userId ? `user ${userId}` : null,
    extras.length ? extras.join(' ') : null,
    ip || null,
  ]
    .filter(Boolean)
    .join(' · ');
}

function securityLog(event, req, details = {}) {
  const entry = {
    type: 'security',
    event,
    at: new Date().toISOString(),
    requestId: req?.id,
    ip: req?.ip,
    method: req?.method,
    path: req?.originalUrl?.split('?')[0],
    userId: req?.user?.id,
    ...details,
  };
  console.warn(env.isProd ? JSON.stringify(entry) : readableLine(entry));
}

/** Marks an error whose security event was already written, so the error handler does not log it twice. */
function alreadyLogged(err) {
  err.securityLogged = true;
  return err;
}

module.exports = { securityLog, maskEmail, alreadyLogged };
