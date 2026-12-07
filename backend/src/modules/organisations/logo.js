/**
 * Organisation logos: upload (super admin), removal, and serving the image to members.
 */
const { pool } = require('../../config/db');
const AppError = require('../../utils/AppError');
const { logAudit } = require('../audit/service');

const MAX_LOGO_BYTES = 10 * 1024 * 1024;

/** Only raster formats, recognised by their file signature (SVG is refused: it can carry scripts). */
function detectMime(buf) {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'image/png';
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    return 'image/webp';
  }
  return null;
}

/** Version number clients put in the logo URL so a new upload is fetched straight away. */
function logoVersion(updatedAt) {
  return updatedAt ? new Date(updatedAt).getTime() : null;
}

async function assertOrganisation(id) {
  const [rows] = await pool.query('SELECT id, name FROM organisations WHERE id = ?', [id]);
  if (!rows[0]) throw AppError.notFound('Organisation not found');
  return rows[0];
}

/** `image` is a data URL: data:image/png;base64,... */
async function setLogo(user, id, { image }) {
  const org = await assertOrganisation(id);
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(image);
  if (!match) {
    throw AppError.badRequest('Upload a PNG, JPEG or WebP image', { image: 'Use a PNG, JPEG or WebP image' });
  }
  const buf = Buffer.from(match[2], 'base64');
  if (buf.length > MAX_LOGO_BYTES) {
    throw AppError.badRequest('The logo must be 10 MB or smaller', { image: 'The logo must be 10 MB or smaller' });
  }
  const mime = detectMime(buf);
  if (!mime || mime !== match[1]) {
    throw AppError.badRequest('This file is not a valid PNG, JPEG or WebP image', { image: 'Not a valid image file' });
  }
  await pool.query('UPDATE organisations SET logo = ?, logo_mime = ?, logo_updated_at = CURRENT_TIMESTAMP WHERE id = ?', [
    buf,
    mime,
    id,
  ]);
  await logAudit({
    organisationId: id,
    userId: user.id,
    action: 'update_logo',
    entity: 'organisations',
    entityId: id,
    meta: { name: org.name, bytes: buf.length, mime },
  });
  const [[row]] = await pool.query('SELECT logo_updated_at FROM organisations WHERE id = ?', [id]);
  return { id: Number(id), logoVersion: logoVersion(row.logo_updated_at) };
}

async function removeLogo(user, id) {
  const org = await assertOrganisation(id);
  await pool.query('UPDATE organisations SET logo = NULL, logo_mime = NULL, logo_updated_at = NULL WHERE id = ?', [id]);
  await logAudit({
    organisationId: id,
    userId: user.id,
    action: 'remove_logo',
    entity: 'organisations',
    entityId: id,
    meta: { name: org.name },
  });
  return { id: Number(id), logoVersion: null };
}

/** The image itself: members of the organisation and super admins only; everyone else gets 404. */
async function getLogo(user, id) {
  const allowed = user.role === 'super_admin' || Number(user.organisationId) === Number(id);
  if (!allowed) throw AppError.notFound('Logo not found');
  const [rows] = await pool.query('SELECT logo, logo_mime, logo_updated_at FROM organisations WHERE id = ?', [id]);
  if (!rows[0]?.logo) throw AppError.notFound('Logo not found');
  return { data: rows[0].logo, mime: rows[0].logo_mime, version: logoVersion(rows[0].logo_updated_at) };
}

module.exports = { MAX_LOGO_BYTES, setLogo, removeLogo, getLogo, logoVersion, detectMime };
