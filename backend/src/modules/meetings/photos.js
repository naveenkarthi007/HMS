const path = require('path');
const multer = require('multer');
const AppError = require('../../utils/AppError');
const { detectAttachmentMime, sanitizeFileName } = require('../complaints/attachments');

/** Meeting proof: 1–5 photos, JPG / PNG / WEBP only (checked by content), 10 MB each. */
const MIN_PHOTOS = 1;
const MAX_PHOTOS = 5;
const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const PHOTO_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const PHOTO_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PHOTO_BYTES, files: MAX_PHOTOS, fields: 5, fieldSize: 1024 },
}).array('photos', MAX_PHOTOS);

const photoError = (message, code = 'INVALID_PHOTOS') => new AppError(400, code, message, { photos: message });

/**
 * Parses multipart/form-data with `photos` (3–5 files) and plain fields (e.g. `code`). Each file is checked by
 * extension, by its real content (magic bytes) and by size; the declared type must match the content.
 * Puts the checked files on req.photos.
 */
function uploadMeetingPhotos(req, res, next) {
  if (!req.is('multipart/form-data')) {
    return next(photoError(`Attach ${MIN_PHOTOS} to ${MAX_PHOTOS} photos`));
  }
  return upload(req, res, (err) => {
    if (err) {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE')
          return next(photoError('Each photo must be 10 MB or smaller', 'FILE_TOO_LARGE'));
        if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
          return next(photoError(`Attach at most ${MAX_PHOTOS} photos`, 'TOO_MANY_FILES'));
        }
        return next(photoError('The photos could not be read', 'UPLOAD_ERROR'));
      }
      return next(err);
    }
    const files = Array.isArray(req.files) ? req.files : [];
    if (files.length < MIN_PHOTOS || files.length > MAX_PHOTOS) {
      return next(photoError(`Attach ${MIN_PHOTOS} to ${MAX_PHOTOS} photos (you attached ${files.length})`));
    }
    const photos = [];
    for (const file of files) {
      if (!file.buffer?.length) return next(photoError('Empty files cannot be attached'));
      const ext = path.extname(file.originalname || '').toLowerCase();
      if (!PHOTO_EXTENSIONS.has(ext)) return next(photoError('Only JPG, PNG and WEBP photos are allowed'));
      const detected = detectAttachmentMime(file.buffer);
      if (!detected || !PHOTO_MIMES.has(detected)) {
        return next(photoError(`“${sanitizeFileName(file.originalname)}” is not a JPG, PNG or WEBP image`));
      }
      const declared = String(file.mimetype || '')
        .toLowerCase()
        .replace('image/jpg', 'image/jpeg');
      if (declared && declared !== 'application/octet-stream' && declared !== detected) {
        return next(photoError('A photo’s content does not match its file type'));
      }
      photos.push({
        fileName: sanitizeFileName(file.originalname),
        mimeType: detected,
        fileSize: file.buffer.length,
        buffer: file.buffer,
      });
    }
    req.photos = photos;
    return next();
  });
}

module.exports = { uploadMeetingPhotos, MIN_PHOTOS, MAX_PHOTOS, MAX_PHOTO_BYTES };
