/**
 * Rate limits (in-memory store: one API process; use a shared store such as Redis when running
 * several API instances behind a load balancer).
 *
 * Students on a campus network often share one public IP, so signed-in traffic is limited per
 * user, not per IP. Anonymous traffic is limited per IP, and sign-in is additionally limited per
 * account so a password cannot be guessed from many IPs.
 */
const rateLimit = require('express-rate-limit');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { sha256, openToken } = require('../modules/auth/tokens');
const { securityLog } = require('../utils/securityLog');

const MINUTE = 60 * 1000;

/**
 * Works out who is calling without touching the database: a validly *signed* access or refresh
 * cookie (expired is fine) identifies the user; otherwise the client IP is used.
 */
function identifyRequester(req, res, next) {
  const tryToken = (rawToken, secret) => {
    const token = rawToken && openToken(rawToken);
    if (!token) return null;
    try {
      const payload = jwt.verify(token, secret, { algorithms: ['HS256'], ignoreExpiration: true });
      return /^\d+$/.test(String(payload.sub)) ? String(payload.sub) : null;
    } catch {
      return null;
    }
  };
  const userId =
    tryToken(req.cookies?.access_token, env.JWT_ACCESS_SECRET) ||
    tryToken(req.cookies?.refresh_token, env.JWT_REFRESH_SECRET);
  req.rateLimitKey = userId ? `user:${userId}` : `ip:${req.ip}`;
  next();
}

function refuse(req, res, { name, resetAt, message }) {
  const retryAfterSeconds = Math.max(1, Math.ceil((resetAt - Date.now()) / 1000));
  securityLog('rate_limited', req, { limiter: name });
  res.setHeader('Retry-After', String(retryAfterSeconds));
  res.status(429).json({
    success: false,
    error: {
      code: 'RATE_LIMITED',
      message: message || `Too many requests. Please wait ${retryAfterSeconds} seconds and try again.`,
      details: { retryAfterSeconds },
    },
  });
}

function createLimiter({ name, windowMs, limit, keyGenerator, skipSuccessfulRequests = false, message }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skipSuccessfulRequests,
    // A busy server (5xx) is not the caller's failure.
    requestWasSuccessful: (req, res) => res.statusCode < 400 || res.statusCode >= 500,
    keyGenerator: keyGenerator || ((req) => req.rateLimitKey || `ip:${req.ip}`),
    handler: (req, res) => {
      const resetAt = req.rateLimit?.resetTime ? new Date(req.rateLimit.resetTime).getTime() : Date.now() + windowMs;
      refuse(req, res, { name, resetAt, message });
    },
  });
}

/** Every API call: 1500 per 15 minutes per signed-in user, RATE_LIMIT_IP_REQUESTS per anonymous IP. */
const apiLimiter = createLimiter({
  name: 'api',
  windowMs: 15 * MINUTE,
  limit: (req) => (String(req.rateLimitKey).startsWith('user:') ? 1500 : env.RATE_LIMIT_IP_REQUESTS),
});

/**
 * Failed sign-ins per IP. Only answers that really failed are counted: express-rate-limit counts every attempt
 * until it is answered, which refuses a hostel full of people who sign in at the same moment.
 * `MAX_PENDING_PER_IP` bounds how much work one address can queue before its first failure is known.
 */
const MAX_PENDING_PER_IP = 5000;
const FAILED_LOGINS_MESSAGE = 'Too many failed sign-in attempts from this network. Please try again in 15 minutes.';
const loginIpLimiter = (() => {
  const windowMs = 15 * MINUTE;
  const pending = new Map();
  let failures = new Map();
  let resetAt = Date.now() + windowMs;
  const tooManyFailures = (key) => (failures.get(key) || 0) >= env.RATE_LIMIT_IP_FAILED_LOGINS;
  return function limitFailedLogins(req, res, next) {
    if (Date.now() >= resetAt) {
      failures = new Map();
      resetAt = Date.now() + windowMs;
    }
    const key = req.ip;
    const waiting = pending.get(key) || 0;
    if (tooManyFailures(key)) return refuse(req, res, { name: 'login_ip', resetAt, message: FAILED_LOGINS_MESSAGE });
    if (waiting >= MAX_PENDING_PER_IP) {
      const message = 'Many people are signing in right now. Please try again in a minute.';
      return refuse(req, res, { name: 'login_ip_pending', resetAt: Date.now() + MINUTE, message });
    }
    pending.set(key, waiting + 1);
    // Asked again when this attempt gets its turn: a burst must not slip past the limit while it waits.
    req.tooManyFailedLogins = () => tooManyFailures(key);
    res.once('close', () => {
      const left = pending.get(key) - 1;
      if (left) pending.set(key, left);
      else pending.delete(key);
      if (res.statusCode >= 400 && res.statusCode < 500) failures.set(key, (failures.get(key) || 0) + 1);
    });
    return next();
  };
})();

/** Failed sign-ins per account, whatever the IP (the same message is used for unknown emails). */
const loginAccountLimiter = createLimiter({
  name: 'login_account',
  windowMs: 15 * MINUTE,
  limit: 8,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `email:${sha256(String(req.body?.email || '').trim().toLowerCase())}`,
  message: 'Too many failed sign-in attempts for this account. Please try again in 15 minutes.',
});

/** Token refreshes per user (normal use is one every ~15 minutes per open browser). */
const refreshLimiter = createLimiter({ name: 'refresh', windowMs: 15 * MINUTE, limit: 60 });

/** Password changes per user. */
const passwordLimiter = createLimiter({ name: 'password', windowMs: 15 * MINUTE, limit: 10 });

/** CSV imports per user (initial setup often means several files and retries after fixing errors). */
const importLimiter = createLimiter({ name: 'import', windowMs: 15 * MINUTE, limit: 60 });

/** CSV exports per user. */
const exportLimiter = createLimiter({ name: 'export', windowMs: 15 * MINUTE, limit: 60 });

/** File uploads per user: each can hold many megabytes in memory and in the database. */
const uploadLimiter = createLimiter({ name: 'upload', windowMs: 15 * MINUTE, limit: 30 });

const UPLOAD_PATHS = /^\/(complaints|discipline|smart-cards\/requests|meetings\/\d+\/photos)\/?$/;

/** Applies the import/export limiters to every `POST …/import` and `GET …/export`, and the upload limiter. */
function bulkLimits(req, res, next) {
  if (req.method === 'POST' && UPLOAD_PATHS.test(req.path)) return uploadLimiter(req, res, next);
  if (req.method === 'POST' && /\/import\/?$/.test(req.path)) return importLimiter(req, res, next);
  if (req.method === 'GET' && /\/export\/?$/.test(req.path)) return exportLimiter(req, res, next);
  return next();
}

module.exports = {
  identifyRequester,
  apiLimiter,
  loginIpLimiter,
  loginAccountLimiter,
  refreshLimiter,
  passwordLimiter,
  FAILED_LOGINS_MESSAGE,
  bulkLimits,
};
