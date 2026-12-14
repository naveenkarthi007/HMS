const env = require('../config/env');
const AppError = require('../utils/AppError');
const { securityLog, alreadyLogged } = require('../utils/securityLog');

/** Methods the API uses to change data; any other method has no route and ends in a 404. */
const STATE_CHANGING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function originOf(value) {
  if (!value) return null;
  try {
    return new URL(value).origin;
  } catch {
    return 'invalid';
  }
}

/** Same host as the API (the SPA is served from the same site) or an explicitly allowed origin. */
function isTrustedOrigin(origin, req) {
  if (env.corsOrigins.includes(origin)) return true;
  try {
    return new URL(origin).host === req.get('host');
  } catch {
    return false;
  }
}

/**
 * CSRF defence for cookie-authenticated, state-changing requests (defence in depth on top of
 * SameSite=Strict cookies and the CORS allowlist):
 *  1. A custom header is required. Browsers only let a cross-site page send it after a CORS
 *     preflight, which the allowlist rejects; HTML forms cannot send it at all.
 *  2. When the browser reports where the request came from (Origin, else Referer), it must be
 *     this site or an allowed origin.
 *  3. Request bodies must be JSON (no form encodings).
 */
function csrfProtection(req, res, next) {
  if (!STATE_CHANGING.has(req.method)) return next();

  if (req.get('x-requested-with') !== 'XMLHttpRequest') {
    securityLog('csrf_blocked', req, { reason: 'missing_header' });
    return next(alreadyLogged(AppError.forbidden(AppError.DENIED_MESSAGE, 'CSRF_BLOCKED')));
  }

  const source = originOf(req.get('origin')) || originOf(req.get('referer'));
  if (source && !isTrustedOrigin(source, req)) {
    securityLog('csrf_blocked', req, { reason: 'untrusted_origin', origin: source });
    return next(alreadyLogged(AppError.forbidden(AppError.DENIED_MESSAGE, 'CSRF_BLOCKED')));
  }

  const hasBody = Number(req.get('content-length') || 0) > 0 || req.get('transfer-encoding') !== undefined;
  // Multipart only where files are uploaded: new complaints and disciplinary issues, meeting photos and smart card photos.
  const allowsMultipart =
    req.method === 'POST' &&
    (/^\/(complaints|discipline)\/?$/.test(req.path) ||
      /^\/meetings\/\d+\/photos\/?$/.test(req.path) ||
      /^\/smart-cards\/requests\/?$/.test(req.path));
  if (hasBody && !req.is('application/json') && !(allowsMultipart && req.is('multipart/form-data'))) {
    return next(new AppError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Send the request body as JSON'));
  }
  return next();
}

module.exports = { csrfProtection, isTrustedOrigin };
