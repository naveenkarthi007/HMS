/**
 * Field-level encryption for personal contact details stored in MySQL
 * (users.phone, students.guardian_name, students.guardian_phone, students.address).
 *
 * - AES-256-GCM with a random 96-bit IV per value; the auth tag detects tampering.
 * - Stored format: "enc:v1:" + base64(iv | tag | ciphertext). The version prefix allows key rotation later.
 * - Values without the prefix are treated as legacy plaintext, so a half-migrated database still reads.
 * - Phone numbers also get a keyed HMAC "blind index" so admins can search by the full number
 *   without the database ever holding the number in clear text.
 *
 * Two sub-keys are derived from DATA_ENCRYPTION_KEY with HKDF, so the index key and the
 * encryption key are never the same bytes.
 */
const crypto = require('crypto');
const env = require('../config/env');

const PREFIX = 'enc:v1:';
const IV_BYTES = 12;
const TAG_BYTES = 16;

const derive = (info) => Buffer.from(crypto.hkdfSync('sha256', env.dataKey, Buffer.alloc(0), info, 32));
const ENC_KEY = derive('hms/field-encryption/v1');
const INDEX_KEY = derive('hms/blind-index/v1');

function isEncrypted(value) {
  return typeof value === 'string' && value.startsWith(PREFIX);
}

/** Encrypts a string. null / undefined / '' are stored as NULL. Already-encrypted values pass through. */
function encrypt(value) {
  if (value === null || value === undefined) return null;
  const text = String(value);
  if (text === '') return null;
  if (isEncrypted(text)) return text;
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv('aes-256-gcm', ENC_KEY, iv);
  const ciphertext = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return PREFIX + Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString('base64');
}

/** Decrypts a stored value. Plaintext (legacy) values are returned unchanged. */
function decrypt(value) {
  if (value === null || value === undefined) return null;
  if (!isEncrypted(value)) return value;
  const raw = Buffer.from(value.slice(PREFIX.length), 'base64');
  if (raw.length < IV_BYTES + TAG_BYTES) throw new Error('Encrypted value is truncated');
  const decipher = crypto.createDecipheriv('aes-256-gcm', ENC_KEY, raw.subarray(0, IV_BYTES));
  decipher.setAuthTag(raw.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
  return Buffer.concat([decipher.update(raw.subarray(IV_BYTES + TAG_BYTES)), decipher.final()]).toString('utf8');
}

/**
 * Same as decrypt, but a value that cannot be decrypted (wrong key, corrupted row) becomes null
 * instead of failing the whole request. The problem is logged without the value.
 */
function safeDecrypt(value) {
  try {
    return decrypt(value);
  } catch (err) {
    console.error('[crypto] could not decrypt a stored field:', err.message);
    return null;
  }
}

/**
 * Normalises a phone number for the blind index: digits only, last 10 digits
 * (so "+91 98765 43210", "098765 43210" and "9876543210" match each other).
 * Returns null when fewer than 6 digits are present.
 */
function normalisePhone(value) {
  if (value === null || value === undefined) return null;
  const digits = String(value).replace(/\D/g, '');
  if (digits.length < 6) return null;
  return digits.length > 10 ? digits.slice(-10) : digits;
}

/** Keyed HMAC-SHA256 of the normalised phone, hex encoded (64 chars), or null. */
function phoneIndex(value) {
  const normalised = normalisePhone(value);
  if (!normalised) return null;
  return crypto.createHmac('sha256', INDEX_KEY).update(normalised).digest('hex');
}

/** Returns a copy of `row` with the given keys decrypted. */
function decryptFields(row, keys) {
  if (!row) return row;
  const out = { ...row };
  for (const key of keys) if (key in out) out[key] = safeDecrypt(out[key]);
  return out;
}

/** Decrypts the given keys on every row of a result set. */
function decryptRows(rows, keys) {
  return rows.map((row) => decryptFields(row, keys));
}

module.exports = {
  PREFIX,
  isEncrypted,
  encrypt,
  decrypt,
  safeDecrypt,
  normalisePhone,
  phoneIndex,
  decryptFields,
  decryptRows,
};
