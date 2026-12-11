const path = require('path');
const multer = require('multer');
const AppError = require('../../utils/AppError');

const MAX_ATTACHMENTS = 5;
const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024; // 25 MB per file

const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);
const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.pdf']);

/**
 * Recognises allowed attachment formats by their binary file signature (magic bytes).
 * Refuses SVG, HTML, scripts, and disguised files.
 */
function detectAttachmentMime(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 5) return null;
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'image/png';
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    return 'image/webp';
  }
  if (buf.subarray(0, 5).equals(Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d]))) {
    return 'application/pdf';
  }
  return null;
}

function sanitizeFileName(name) {
  const base = path.basename(String(name || 'attachment'));
  const cleaned = base
    .replace(/[^\w.\- ()]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  return (cleaned || 'attachment').slice(0, 200);
}

function normalizeMime(mime) {
  if (!mime) return '';
  const lower = String(mime).toLowerCase().trim();
  if (lower === 'image/jpg') return 'image/jpeg';
  return lower;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_ATTACHMENT_BYTES,
    files: MAX_ATTACHMENTS,
    // Only three short text fields come with the files; without these limits they are unbounded.
    fields: 10,
    fieldSize: 16 * 1024,
    parts: MAX_ATTACHMENTS + 10,
  },
}).array('attachments', MAX_ATTACHMENTS);

/**
 * Parses multipart/form-data for complaint creation when present, validates up to 5 files
 * (JPG, JPEG, PNG, WEBP, PDF, max 25 MB each) by extension, MIME, and magic bytes.
 * Leaves JSON requests untouched so existing callers continue to work.
 */
function uploadComplaintAttachments(req, res, next) {
  if (!req.is('multipart/form-data')) {
    req.files = [];
    return next();
  }

  return upload(req, res, (err) => {
    if (err) {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return next(
            new AppError(400, 'FILE_TOO_LARGE', 'Each attachment must be 25 MB or smaller', {
              attachments: 'Each attachment must be 25 MB or smaller',
            }),
          );
        }
        if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
          return next(
            new AppError(400, 'TOO_MANY_FILES', `You can attach up to ${MAX_ATTACHMENTS} files per complaint`, {
              attachments: `You can attach up to ${MAX_ATTACHMENTS} files per complaint`,
            }),
          );
        }
        return next(
          new AppError(400, 'UPLOAD_ERROR', err.message || 'Failed to process uploaded attachments', {
            attachments: err.message || 'Failed to process uploaded attachments',
          }),
        );
      }
      return next(err);
    }

    const files = Array.isArray(req.files) ? req.files : [];
    if (files.length > MAX_ATTACHMENTS) {
      return next(
        new AppError(400, 'TOO_MANY_FILES', `You can attach up to ${MAX_ATTACHMENTS} files per complaint`, {
          attachments: `You can attach up to ${MAX_ATTACHMENTS} files per complaint`,
        }),
      );
    }

    const validated = [];
    for (const file of files) {
      if (!file.buffer || file.buffer.length === 0) {
        return next(
          AppError.badRequest('Empty files cannot be attached', {
            attachments: 'Empty files cannot be attached',
          }),
        );
      }
      if (file.buffer.length > MAX_ATTACHMENT_BYTES) {
        return next(
          AppError.badRequest('Each attachment must be 25 MB or smaller', {
            attachments: 'Each attachment must be 25 MB or smaller',
          }),
        );
      }

      const ext = path.extname(file.originalname || '').toLowerCase();
      if (ext && !ALLOWED_EXTENSIONS.has(ext)) {
        return next(
          AppError.badRequest('Only JPG, JPEG, PNG, WEBP, and PDF files are allowed', {
            attachments: 'Only JPG, JPEG, PNG, WEBP, and PDF files are allowed',
          }),
        );
      }

      const detectedMime = detectAttachmentMime(file.buffer);
      if (!detectedMime || !ALLOWED_MIMES.has(detectedMime)) {
        return next(
          AppError.badRequest('Invalid or unsupported file content. Allowed formats: JPG, JPEG, PNG, WEBP, PDF', {
            attachments: 'Invalid or unsupported file content. Allowed formats: JPG, JPEG, PNG, WEBP, PDF',
          }),
        );
      }

      const reportedMime = normalizeMime(file.mimetype);
      if (reportedMime && reportedMime !== 'application/octet-stream' && reportedMime !== detectedMime) {
        return next(
          AppError.badRequest('File content does not match its declared file type', {
            attachments: 'File content does not match its declared file type',
          }),
        );
      }

      validated.push({
        fileName: sanitizeFileName(file.originalname),
        mimeType: detectedMime,
        fileSize: file.buffer.length,
        buffer: file.buffer,
      });
    }

    req.files = validated;
    return next();
  });
}

module.exports = {
  MAX_ATTACHMENTS,
  MAX_ATTACHMENT_BYTES,
  ALLOWED_MIMES,
  detectAttachmentMime,
  sanitizeFileName,
  uploadComplaintAttachments,
};
