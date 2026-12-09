const crypto = require('crypto');
const env = require('../../config/env');
const { encrypt, safeDecrypt } = require('../../utils/fieldCrypto');

/**
 * Meeting start / end OTPs, set by the organiser. Stored twice: encrypted (so the organiser can see them again to
 * announce in the room) and as an HMAC (to check what attendees type, in constant time).
 */
const KEY = Buffer.from(crypto.hkdfSync('sha256', env.dataKey, Buffer.alloc(0), 'hms/meeting-otp/v1', 32));

const randomCode = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');

const hmac = (meetingId, purpose, code) =>
  crypto.createHmac('sha256', KEY).update(`${meetingId}:${purpose}:${code}`).digest('hex');

/** Column values for a meeting's two codes. */
function codeColumns(meetingId, startCode, endCode) {
  return {
    start_code_encrypted: encrypt(startCode),
    start_code_hmac: hmac(meetingId, 'start', startCode),
    end_code_encrypted: encrypt(endCode),
    end_code_hmac: hmac(meetingId, 'end', endCode),
  };
}

function codeMatches(meetingId, purpose, code, storedHmac) {
  if (!storedHmac) return false;
  const expected = Buffer.from(storedHmac, 'hex');
  const given = Buffer.from(hmac(meetingId, purpose, String(code)), 'hex');
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
}

const revealCode = (encrypted) => (encrypted ? safeDecrypt(encrypted) : null);

module.exports = { randomCode, codeColumns, codeMatches, revealCode };
