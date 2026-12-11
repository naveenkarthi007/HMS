const path = require('path');
const multer = require('multer');
const AppError = require('../../utils/AppError');
const { detectAttachmentMime } = require('../complaints/attachments');

/** One photo per person; JPG or PNG only. */
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const SLOTS = ['student', 'father', 'mother', 'guardian'];
const PHOTO_MIMES = new Set(['image/jpeg', 'image/png']);
const PHOTO_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png']);
const PHONE = /^[+0-9 ()-]{7,20}$/;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PHOTO_BYTES, files: SLOTS.length, fields: 12, fieldSize: 1024 },
}).fields(SLOTS.map((slot) => ({ name: `${slot}Photo`, maxCount: 1 })));

const fail = (field, message) => AppError.badRequest(message, { [field]: message });

/**
 * Parses the card form: `<slot>Name`, `<slot>Phone`, `<slot>Photo` for each person, plus `reason`.
 * Puts the checked entries on req.card = { entries, reason }.
 */
function uploadSmartCard(req, res, next) {
  if (!req.is('multipart/form-data')) return next(fail('student', 'Send the photos with the form'));
  return upload(req, res, (err) => {
    if (err) {
      if (!(err instanceof multer.MulterError)) return next(err);
      const slot = String(err.field || 'student').replace(/Photo$/, '');
      return next(
        err.code === 'LIMIT_FILE_SIZE'
          ? fail(slot, 'Each photo must be 5 MB or smaller')
          : fail(slot, 'The photos could not be read'),
      );
    }
    const entries = [];
    for (const slot of SLOTS) {
      const file = req.files?.[`${slot}Photo`]?.[0];
      const name = String(req.body[`${slot}Name`] || '').trim();
      const phone = String(req.body[`${slot}Phone`] || '').trim();
      if (!file && !name && !phone) continue;
      if (name.length < 2 || name.length > 120) return next(fail(slot, 'Enter the name (2–120 characters)'));
      if (!PHONE.test(phone)) return next(fail(slot, 'Enter a valid contact number'));
      let photo = null;
      if (file) {
        const ext = path.extname(file.originalname || '').toLowerCase();
        const mimeType = file.buffer?.length ? detectAttachmentMime(file.buffer) : null;
        if (!PHOTO_EXTENSIONS.has(ext) || !PHOTO_MIMES.has(mimeType)) {
          return next(fail(slot, 'The photo must be a JPG or PNG image'));
        }
        photo = { mimeType, fileSize: file.buffer.length, buffer: file.buffer };
      }
      entries.push({ slot, name, phone, photo });
    }
    if (!entries.length) return next(fail('student', 'Add at least one person'));
    req.card = {
      entries,
      reason:
        String(req.body.reason || '')
          .trim()
          .slice(0, 500) || null,
    };
    return next();
  });
}

module.exports = { uploadSmartCard, MAX_PHOTO_BYTES };
