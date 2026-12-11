/**
 * JWT helpers. Access and refresh tokens use different secrets, a pinned algorithm (HS256),
 * issuer/audience claims and a `typ` claim, so one can never be accepted as the other.
 * The access token only identifies the user and the session; role, organisation and status
 * are read from the database on every request (see middleware/authenticate.js).
 */
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const env = require('../../config/env');
const { encrypt, decrypt, isEncrypted } = require('../../utils/fieldCrypto');

const ISSUER = 'hms-api';
const AUDIENCE = 'hms-web';
const ALGORITHM = 'HS256';

const sha256 = (value) => crypto.createHash('sha256').update(String(value)).digest('hex');

/**
 * Tokens are issued encrypted, so every place that reads one has to open it first.
 * Returns the plain JWT, or null when it cannot be decrypted.
 */
function openToken(rawToken) {
  if (!isEncrypted(rawToken)) return rawToken;
  try {
    return decrypt(rawToken);
  } catch {
    return null;
  }
}

function signAccessToken(userId, sessionId) {
  const expiresInSeconds = env.ACCESS_TOKEN_TTL_MINUTES * 60;
  const token = jwt.sign({ sid: sessionId, typ: 'access' }, env.JWT_ACCESS_SECRET, {
    algorithm: ALGORITHM,
    subject: String(userId),
    issuer: ISSUER,
    audience: AUDIENCE,
    expiresIn: expiresInSeconds,
  });
  return { token: encrypt(token), expiresAt: Date.now() + expiresInSeconds * 1000 };
}

/** Returns `{ userId, sessionId }` or throws (expired, bad signature, wrong type...). */
function verifyAccessToken(rawToken) {
  const token = openToken(rawToken);
  if (!token) throw new jwt.JsonWebTokenError('invalid encrypted token');
  const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, {
    algorithms: [ALGORITHM],
    issuer: ISSUER,
    audience: AUDIENCE,
  });
  if (payload.typ !== 'access' || typeof payload.sid !== 'string' || !/^\d+$/.test(String(payload.sub))) {
    throw new jwt.JsonWebTokenError('invalid token type');
  }
  return { userId: Number(payload.sub), sessionId: payload.sid, expiresAt: payload.exp * 1000 };
}

function signRefreshToken(userId, sessionId, expiresInSeconds) {
  const token = jwt.sign({ sid: sessionId, typ: 'refresh', jti: crypto.randomUUID() }, env.JWT_REFRESH_SECRET, {
    algorithm: ALGORITHM,
    subject: String(userId),
    issuer: ISSUER,
    audience: AUDIENCE,
    expiresIn: Math.max(1, Math.floor(expiresInSeconds)),
  });
  return encrypt(token);
}

function verifyRefreshToken(rawToken) {
  const token = openToken(rawToken);
  if (!token) throw new jwt.JsonWebTokenError('invalid encrypted token');
  const payload = jwt.verify(token, env.JWT_REFRESH_SECRET, {
    algorithms: [ALGORITHM],
    issuer: ISSUER,
    audience: AUDIENCE,
  });
  if (payload.typ !== 'refresh' || typeof payload.sid !== 'string') {
    throw new jwt.JsonWebTokenError('invalid token type');
  }
  return { userId: Number(payload.sub), sessionId: payload.sid };
}

/**
 * Session id from a genuinely signed token of the given kind, even when it has expired
 * (used to sign out a session whose tokens already timed out). Returns null otherwise.
 */
function readSessionId(rawToken, kind) {
  const token = rawToken && openToken(rawToken);
  if (!token) return null;
  try {
    const payload = jwt.verify(token, kind === 'refresh' ? env.JWT_REFRESH_SECRET : env.JWT_ACCESS_SECRET, {
      algorithms: [ALGORITHM],
      issuer: ISSUER,
      audience: AUDIENCE,
      ignoreExpiration: true,
    });
    return payload.typ === kind && typeof payload.sid === 'string' ? payload.sid : null;
  } catch {
    return null;
  }
}

module.exports = {
  sha256,
  openToken,
  signAccessToken,
  verifyAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  readSessionId,
};
