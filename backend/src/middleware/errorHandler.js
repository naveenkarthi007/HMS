const { ZodError } = require('zod');
const env = require('../config/env');
const { isDbUnavailableError } = require('../config/db');
const AppError = require('../utils/AppError');
const { securityLog } = require('../utils/securityLog');
const { formatZodError } = require('./validate');

/** Unknown endpoint or method: same answer for everything, nothing about the route is echoed back. */
function notFoundHandler(req, res, next) {
  next(new AppError(404, 'NOT_FOUND', AppError.NOT_FOUND_MESSAGE));
}

function mapError(err) {
  if (err instanceof AppError) return err;
  if (err instanceof ZodError) {
    return new AppError(400, 'VALIDATION_ERROR', 'Validation failed', formatZodError(err));
  }
  if (err.type === 'entity.parse.failed') {
    return new AppError(400, 'INVALID_JSON', 'Request body is not valid JSON');
  }
  if (err.type === 'entity.too.large') {
    return new AppError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large');
  }
  if (err.type === 'charset.unsupported' || err.type === 'encoding.unsupported') {
    return new AppError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Unsupported request encoding');
  }
  if (isDbUnavailableError(err)) {
    return new AppError(503, 'SERVICE_UNAVAILABLE', 'The service is busy right now. Please try again in a moment.');
  }
  switch (err.code) {
    case 'ER_DUP_ENTRY':
      return new AppError(409, 'DUPLICATE', 'A record with the same unique value already exists');
    case 'ER_ROW_IS_REFERENCED':
    case 'ER_ROW_IS_REFERENCED_2':
      return new AppError(409, 'IN_USE', 'This record is referenced by other data and cannot be deleted');
    case 'ER_NO_REFERENCED_ROW':
    case 'ER_NO_REFERENCED_ROW_2':
      return new AppError(400, 'INVALID_REFERENCE', 'A referenced record does not exist');
    case 'ER_CHECK_CONSTRAINT_VIOLATED':
      return new AppError(400, 'CONSTRAINT_VIOLATION', 'A value is outside the allowed range');
    case 'ER_BAD_NULL_ERROR':
      return new AppError(400, 'MISSING_VALUE', 'A required value is missing');
    case 'ER_TRUNCATED_WRONG_VALUE':
    case 'ER_TRUNCATED_WRONG_VALUE_FOR_FIELD':
    case 'ER_WRONG_VALUE':
    case 'ER_DATA_TOO_LONG':
    case 'ER_WARN_DATA_OUT_OF_RANGE':
      return new AppError(400, 'INVALID_VALUE', 'A value is invalid or out of range');
    default:
      return null;
  }
}

/**
 * Logs an unexpected error without request data or SQL parameters:
 * mysql2 errors carry the full statement (with values such as password hashes) in `err.sql`.
 */
function logUnexpected(req, err) {
  const safe = {
    requestId: req.id,
    method: req.method,
    path: req.originalUrl.split('?')[0],
    name: err?.name,
    code: err?.code,
    message: err?.sqlMessage || err?.message,
  };
  console.error('[error]', JSON.stringify(safe));
  if (err?.stack && !err.sql) console.error(err.stack);
}

/**
 * Refusals that happen in normal use, not attacks, so they are not security events:
 * the access cookie expired (the browser drops it after 15 minutes, so the next call has none and
 * the app refreshes silently), a stale or rotated refresh cookie, and a pending first-login
 * password change. Every request still appears in the normal access log.
 */
const ROUTINE_CODES = new Set([
  'UNAUTHORIZED',
  'TOKEN_EXPIRED',
  'NO_REFRESH_TOKEN',
  'REFRESH_TOKEN_EXPIRED',
  'REFRESH_TOKEN_ROTATED',
  'PASSWORD_CHANGE_REQUIRED',
]);

function logSecurityEvent(req, appErr) {
  // A more specific event (login_failed, csrf_blocked, refresh_token_reuse …) was already written.
  if (appErr.securityLogged || ROUTINE_CODES.has(appErr.code)) return;
  if (appErr.statusCode === 401 || appErr.statusCode === 403) {
    securityLog('access_denied', req, { status: appErr.statusCode, code: appErr.code });
  } else if (appErr.statusCode === 404 && appErr.message === AppError.NOT_FOUND_MESSAGE) {
    securityLog('unknown_endpoint', req, { status: 404 });
  }
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  const mapped = mapError(err);
  const appErr = mapped || new AppError(500, 'INTERNAL_ERROR', 'Something went wrong. Please try again later.');

  if (!mapped || appErr.statusCode >= 500) logUnexpected(req, err);
  logSecurityEvent(req, appErr);

  // The generic "denied / not found" replies carry only the message; every other error keeps its
  // machine-readable code and field details, which the SPA needs (validation, password change, …).
  const genericDenial = appErr.message === AppError.DENIED_MESSAGE;
  const body = {
    success: false,
    error: genericDenial
      ? { message: appErr.message }
      : {
          code: appErr.code,
          message: appErr.message,
          details: appErr.details ?? null,
        },
  };
  if (appErr.statusCode >= 500) body.error.requestId = req.id;
  if (env.isDev && !mapped && err.stack && !err.sql) body.error.stack = err.stack;
  if (appErr.statusCode === 503) res.setHeader('Retry-After', '5');

  res.status(appErr.statusCode).json(body);
}

module.exports = { errorHandler, notFoundHandler };
