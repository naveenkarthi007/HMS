const { pool, withTransaction } = require('../../config/db');
const AppError = require('../../utils/AppError');
const { parseImport, addRowError, checkDuplicates, failIfErrors } = require('../../utils/importer');
const { getManagedGender, SUPPORT_ROLES } = require('../../utils/roles');
const { logAudit } = require('../audit/service');
const { messImportRow } = require('./validation');

function monthRange(month) {
  const [year, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(year, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}` };
}

/** Sides (boys / girls) whose mess menu this user can view or edit. */
function accessibleSides(user) {
  const managed = getManagedGender(user);
  if (managed) return [managed];
  // Side-bound staff without a side get nothing rather than everything.
  return SUPPORT_ROLES.includes(user.role) ? [] : ['male', 'female'];
}

/** The hostel a student currently lives in (from the active allocation), or null. */
async function studentHostel(user) {
  const [rows] = await pool.query(
    `SELECT h.id, h.name, h.code, h.gender
       FROM students s
       JOIN allocations a ON a.student_id = s.id AND a.status = 'active'
       JOIN rooms r ON r.id = a.room_id
       JOIN hostels h ON h.id = r.hostel_id
      WHERE s.user_id = ? AND s.organisation_id = ?`,
    [user.id, user.organisationId],
  );
  return rows[0] || null;
}

async function resolveSide(user, requestedGender) {
  if (user.role === 'student') {
    const hostel = await studentHostel(user);
    return { gender: hostel?.gender || null, sides: hostel ? [hostel.gender] : [], hostel };
  }
  if (!user.organisationId) throw AppError.badRequest('Select an organisation');
  const sides = accessibleSides(user);
  const gender = requestedGender || sides[0];
  if (!sides.includes(gender)) throw AppError.forbidden('You do not have access to this hostel side');
  return { gender, sides, hostel: null };
}

async function month(user, { month: monthValue, gender: requestedGender }) {
  const { gender, sides, hostel } = await resolveSide(user, requestedGender);
  if (!gender) return { gender: null, sides: [], hostel: null, month: monthValue, menus: [] };

  const { from, to } = monthRange(monthValue);
  const [menus] = await pool.query(
    `SELECT m.id, m.gender, m.date, m.breakfast, m.lunch, m.snacks, m.dinner, m.notes, m.updated_at AS updatedAt,
            u.name AS updatedByName
       FROM mess_menus m
       LEFT JOIN users u ON u.id = m.updated_by
      WHERE m.organisation_id = ? AND m.gender = ? AND m.date BETWEEN ? AND ?
      ORDER BY m.date`,
    [user.organisationId, gender, from, to],
  );
  return { gender, sides, hostel, month: monthValue, menus };
}

async function upsert(user, { gender: requestedGender, date }, body) {
  const { gender } = await resolveSide(user, requestedGender);
  const values = [
    body.breakfast ?? null,
    body.lunch ?? null,
    body.snacks ?? null,
    body.dinner ?? null,
    body.notes ?? null,
  ];
  await pool.query(
    `INSERT INTO mess_menus (organisation_id, gender, date, breakfast, lunch, snacks, dinner, notes, updated_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) AS incoming
     ON DUPLICATE KEY UPDATE breakfast = incoming.breakfast, lunch = incoming.lunch, snacks = incoming.snacks,
                             dinner = incoming.dinner, notes = incoming.notes, updated_by = incoming.updated_by`,
    [user.organisationId, gender, date, ...values, user.id],
  );
  await logAudit({
    organisationId: user.organisationId,
    userId: user.id,
    action: 'upsert',
    entity: 'mess_menus',
    meta: { gender, date },
  });
  const [rows] = await pool.query(
    `SELECT m.id, m.gender, m.date, m.breakfast, m.lunch, m.snacks, m.dinner, m.notes, m.updated_at AS updatedAt,
            u.name AS updatedByName
       FROM mess_menus m LEFT JOIN users u ON u.id = m.updated_by
      WHERE m.organisation_id = ? AND m.gender = ? AND m.date = ?`,
    [user.organisationId, gender, date],
  );
  return rows[0];
}

async function remove(user, { gender: requestedGender, date }) {
  const { gender } = await resolveSide(user, requestedGender);
  const [result] = await pool.query(
    'DELETE FROM mess_menus WHERE organisation_id = ? AND gender = ? AND date = ?',
    [user.organisationId, gender, date],
  );
  if (!result.affectedRows) throw AppError.notFound('No menu for this day');
  await logAudit({
    organisationId: user.organisationId,
    userId: user.id,
    action: 'delete',
    entity: 'mess_menus',
    meta: { gender, date },
  });
}

/**
 * CSV import: gender (male/female or boys/girls), date, breakfast, lunch, snacks, dinner, notes.
 * Creates or replaces each day's menu for that hostel side.
 */
async function importCsv(user, { csv }) {
  if (!user.organisationId) throw AppError.badRequest('Select an organisation');
  const { rows, errors } = parseImport(csv, { required: ['gender', 'date'], rowSchema: messImportRow });
  checkDuplicates(rows, errors, 'date', (r) => `${r.gender}|${r.date}`);

  const sides = accessibleSides(user);
  for (const r of rows) {
    if (!sides.includes(r.gender)) {
      addRowError(errors, r.line, 'gender', `You do not manage ${r.gender === 'male' ? 'boys' : 'girls'} hostels`);
    }
  }
  failIfErrors(errors);

  await withTransaction(async (conn) => {
    await conn.query(
      `INSERT INTO mess_menus (organisation_id, gender, date, breakfast, lunch, snacks, dinner, notes, updated_by)
       VALUES ? AS incoming
       ON DUPLICATE KEY UPDATE breakfast = incoming.breakfast, lunch = incoming.lunch, snacks = incoming.snacks,
                               dinner = incoming.dinner, notes = incoming.notes, updated_by = incoming.updated_by`,
      [rows.map((r) => [user.organisationId, r.gender, r.date, r.breakfast, r.lunch, r.snacks, r.dinner, r.notes, user.id])],
    );
    await logAudit(
      {
        organisationId: user.organisationId,
        userId: user.id,
        action: 'import',
        entity: 'mess_menus',
        meta: { count: rows.length },
        live: { genders: [...new Set(rows.map((r) => r.gender))] },
      },
      conn,
    );
  });
  return { imported: rows.length };
}

module.exports = { accessibleSides, month, upsert, remove, importCsv };
