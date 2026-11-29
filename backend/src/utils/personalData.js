/**
 * Helpers for reading and writing the encrypted contact columns consistently across modules.
 * See utils/fieldCrypto.js for the format.
 */
const { encrypt, phoneIndex, normalisePhone, decryptRows, decryptFields } = require('./fieldCrypto');
const { likeParam } = require('./pagination');

/** Column values for users.phone + users.phone_hash. `undefined` means "not provided". */
function phoneColumns(phone) {
  if (phone === undefined) return {};
  return { phone: encrypt(phone), phone_hash: phoneIndex(phone) };
}

/** Encrypts an optional text value (`undefined` stays undefined so partial updates skip it). */
function encryptOptional(value) {
  return value === undefined ? undefined : encrypt(value);
}

/**
 * WHERE fragment for a list search box over plain text columns, plus an exact match on the
 * phone blind index when the search looks like a phone number (phones are encrypted, so a
 * partial phone search is not possible).
 * @returns {{ sql: string, params: unknown[] }}
 */
function searchClause(search, textColumns, phoneHashColumn = 'u.phone_hash') {
  const like = likeParam(search);
  const parts = textColumns.map((column) => `${column} LIKE ?`);
  const params = textColumns.map(() => like);
  const digits = String(search).replace(/[\s()+-]/g, '');
  if (phoneHashColumn && /^\d{6,15}$/.test(digits) && normalisePhone(search)) {
    parts.push(`${phoneHashColumn} = ?`);
    params.push(phoneIndex(search));
  }
  return { sql: `(${parts.join(' OR ')})`, params };
}

/** Keys of the camelCase result fields that hold encrypted values. */
const USER_CONTACT_FIELDS = ['phone'];
const STUDENT_CONTACT_FIELDS = ['phone', 'guardianName', 'guardianPhone', 'address'];

module.exports = {
  phoneColumns,
  encryptOptional,
  searchClause,
  decryptRows,
  decryptFields,
  USER_CONTACT_FIELDS,
  STUDENT_CONTACT_FIELDS,
};
