const crypto = require('crypto');
const env = require('../config/env');

const PREFIX = 'hms_enc:';
const IV_BYTES = 12;
const TAG_BYTES = 16;

/**
 * Derive an encryption key dedicated for cookie encoding so raw JWTs and refresh tokens
 * are never stored openly in cookies.
 */
let cookieKey;
try {
  const secretSource = env.dataKey || Buffer.from(env.JWT_ACCESS_SECRET || 'hms-cookie-fallback-secret-at-least-32-chars');
  cookieKey = Buffer.from(crypto.hkdfSync('sha256', secretSource, Buffer.alloc(0), 'hms/cookie-token-encoding/v1', 32));
} catch {
  cookieKey = crypto.createHash('sha256').update(env.JWT_ACCESS_SECRET || 'hms-cookie-secret').digest();
}

/**
 * Encodes an access or refresh token into an encrypted, tamper-proof, URL-safe string.
 */
function encodeCookieToken(token) {
  if (!token || typeof token !== 'string') return token;
  try {
    const iv = crypto.randomBytes(IV_BYTES);
    const cipher = crypto.createCipheriv('aes-256-gcm', cookieKey, iv);
    const ciphertext = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    const payload = Buffer.concat([iv, tag, ciphertext]).toString('base64url');
    return `${PREFIX}${payload}`;
  } catch (err) {
    console.error('[cookieCodec] failed to encode token:', err.message);
    return token;
  }
}

/**
 * Decodes an encoded cookie token back to its original plain JWT or refresh token.
 * If the value is not prefixed with PREFIX, returns the raw value for seamless backward compatibility.
 */
function decodeCookieToken(value) {
  if (!value || typeof value !== 'string') return value;
  if (!value.startsWith(PREFIX)) return value;

  try {
    const raw = Buffer.from(value.slice(PREFIX.length), 'base64url');
    if (raw.length < IV_BYTES + TAG_BYTES) return null;
    const iv = raw.subarray(0, IV_BYTES);
    const tag = raw.subarray(IV_BYTES, IV_BYTES + TAG_BYTES);
    const ciphertext = raw.subarray(IV_BYTES + TAG_BYTES);

    const decipher = crypto.createDecipheriv('aes-256-gcm', cookieKey, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch (err) {
    console.error('[cookieCodec] failed to decode cookie token:', err.message);
    return null;
  }
}

module.exports = {
  encodeCookieToken,
  decodeCookieToken,
  PREFIX,
};
