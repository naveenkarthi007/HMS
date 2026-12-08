const bcrypt = require('bcrypt');
const env = require('../../config/env');
const { pool, withTransaction } = require('../../config/db');
const AppError = require('../../utils/AppError');
const { getPagination, getSort, Where } = require('../../utils/pagination');
const { phoneColumns, searchClause, decryptFields, USER_CONTACT_FIELDS } = require('../../utils/personalData');
const { parseImport, addRowError, checkDuplicates, failIfErrors } = require('../../utils/importer');
const { getManagedGender } = require('../../utils/roles');
const { assertRoleSideEnabled, roleSidesOf, SIDE_LABELS } = require('../../utils/roleSwitches');
const { hostelScope } = require('../hostels/service');
const { logAudit } = require('../audit/service');
const { revokeUserSessions } = require('../auth/sessions');
const { wardenImportRow } = require('./validation');

const SORTS = { name: 'u.name', email: 'u.email', createdAt: 'u.created_at' };

const SELECT = `
  SELECT u.id, u.name, u.email, u.gender, u.phone, u.is_active AS isActive, u.last_login_at AS lastLoginAt,
         u.created_at AS createdAt,
         (SELECT GROUP_CONCAT(h.name ORDER BY h.name SEPARATOR ', ')
            FROM hostel_wardens hw JOIN hostels h ON h.id = hw.hostel_id WHERE hw.user_id = u.id) AS hostelNames,
         (SELECT GROUP_CONCAT(h.code ORDER BY h.code SEPARATOR ';')
            FROM hostel_wardens hw JOIN hostels h ON h.id = hw.hostel_id WHERE hw.user_id = u.id) AS hostelCodes,
         (SELECT GROUP_CONCAT(hw.hostel_id ORDER BY hw.hostel_id SEPARATOR ',')
            FROM hostel_wardens hw WHERE hw.user_id = u.id) AS hostelIdList
    FROM users u`;

function normalise(row, assignments = []) {
  if (!row) return row;
  const { hostelIdList, ...rest } = row;
  return {
    ...decryptFields(rest, USER_CONTACT_FIELDS),
    isActive: Boolean(row.isActive),
    hostelIds: hostelIdList ? hostelIdList.split(',').map(Number) : [],
    assignments,
    assignmentSummary: formatAssignmentSummary(assignments),
  };
}

function formatAssignmentSummary(assignments) {
  if (!assignments.length) return '';
  const byHostel = new Map();
  for (const a of assignments) {
    if (!byHostel.has(a.hostelId)) {
      byHostel.set(a.hostelId, { name: a.hostelName, full: false, parts: [] });
    }
    const entry = byHostel.get(a.hostelId);
    if (a.scopeType === 'hostel') {
      entry.full = true;
    } else if (a.scopeType === 'floor') {
      entry.parts.push(`Floor ${a.floor}`);
    } else if (a.scopeType === 'room_range') {
      entry.parts.push(`Rooms ${a.roomStart}–${a.roomEnd}`);
    } else if (a.scopeType === 'room') {
      entry.parts.push(`Room ${a.roomNumber}`);
    }
  }
  return [...byHostel.values()]
    .map((h) => (h.full ? `${h.name} (All)` : `${h.name} (${h.parts.join(', ')})`))
    .join('; ');
}

async function fetchAssignmentsMap(userIds) {
  const map = new Map();
  if (!userIds.length) return map;
  const [rows] = await pool.query(
    `SELECT wa.id, wa.user_id AS userId, wa.hostel_id AS hostelId, h.name AS hostelName, h.code AS hostelCode,
            wa.scope_type AS scopeType, wa.floor, wa.room_start AS roomStart, wa.room_end AS roomEnd,
            wa.room_number AS roomNumber
       FROM warden_assignments wa
       JOIN hostels h ON h.id = wa.hostel_id
      WHERE wa.user_id IN (?)
      ORDER BY h.name, FIELD(wa.scope_type, 'hostel', 'floor', 'room_range', 'room'), wa.floor, wa.room_start, wa.room_number`,
    [userIds],
  );
  for (const r of rows) {
    if (!map.has(r.userId)) map.set(r.userId, []);
    map.get(r.userId).push(r);
  }
  return map;
}

async function list(user, query) {
  const pagination = getPagination(query);
  const where = new Where().add("u.role = 'warden'");
  if (user.role !== 'super_admin') where.add('u.organisation_id = ?', user.organisationId);
  const managedGender = getManagedGender(user);
  where.addIf(managedGender, 'u.gender = ?', managedGender);
  if (query.search) {
    const search = searchClause(query.search, ['u.name', 'u.email']);
    where.add(search.sql, ...search.params);
  }
  where.addIf(query.gender, 'u.gender = ?', query.gender);
  if (query.status) where.add('u.is_active = ?', query.status === 'active' ? 1 : 0);
  where.addIf(
    query.hostelId,
    'EXISTS (SELECT 1 FROM hostel_wardens hw WHERE hw.user_id = u.id AND hw.hostel_id = ?)',
    query.hostelId,
  );

  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM users u ${where.toSql()}`, where.params);
  const [rows] = await pool.query(
    `${SELECT} ${where.toSql()} ORDER BY ${getSort(query.sort, SORTS, 'u.name ASC')} LIMIT ? OFFSET ?`,
    [...where.params, pagination.limit, pagination.offset],
  );
  const assignMap = await fetchAssignmentsMap(rows.map((r) => r.id));
  return { rows: rows.map((r) => normalise(r, assignMap.get(r.id) || [])), total, pagination };
}

async function getById(user, id) {
  const where = new Where().add("u.id = ? AND u.role = 'warden'", id);
  if (user.role !== 'super_admin') where.add('u.organisation_id = ?', user.organisationId);
  where.addIf(getManagedGender(user), 'u.gender = ?', getManagedGender(user));
  const [rows] = await pool.query(`${SELECT} ${where.toSql()}`, where.params);
  if (!rows[0]) throw AppError.notFound('Warden not found');
  const assignMap = await fetchAssignmentsMap([rows[0].id]);
  return normalise(rows[0], assignMap.get(rows[0].id) || []);
}

function normaliseAssignmentItems(input) {
  const rawList = Array.isArray(input?.assignments)
    ? input.assignments
    : (input?.hostelIds || []).map((hostelId) => ({ hostelId, scopeType: 'hostel' }));

  const seen = new Set();
  const items = [];
  for (const item of rawList) {
    const scopeType = item.scopeType || 'hostel';
    const floor = scopeType === 'floor' ? Number(item.floor) : null;
    let roomStart = scopeType === 'room_range' ? String(item.roomStart).trim() : null;
    let roomEnd = scopeType === 'room_range' ? String(item.roomEnd).trim() : null;
    const roomNumber = scopeType === 'room' ? String(item.roomNumber).trim() : null;

    if (scopeType === 'room_range') {
      // Store every range low-to-high (numbers by value, other room numbers alphabetically).
      const numeric = /^\d+$/.test(roomStart) && /^\d+$/.test(roomEnd);
      const reversed = numeric ? Number(roomStart) > Number(roomEnd) : roomStart.toUpperCase() > roomEnd.toUpperCase();
      if (reversed) [roomStart, roomEnd] = [roomEnd, roomStart];
    }

    const key = `${item.hostelId}|${scopeType}|${floor ?? ''}|${roomStart ?? ''}|${roomEnd ?? ''}|${roomNumber ?? ''}`;
    if (!seen.has(key)) {
      seen.add(key);
      items.push({ hostelId: Number(item.hostelId), scopeType, floor, roomStart, roomEnd, roomNumber });
    }
  }
  return items;
}

const isNumeric = (v) => /^\d+$/.test(v);

/** Same rule as wardenRoomMatchSql: numeric ranges compare as numbers, others alphabetically. */
function roomInRange(roomNumber, start, end) {
  if (isNumeric(start) && isNumeric(end)) {
    return isNumeric(roomNumber) && Number(roomNumber) >= Number(start) && Number(roomNumber) <= Number(end);
  }
  const value = roomNumber.toUpperCase();
  return value >= start.toUpperCase() && value <= end.toUpperCase();
}

/**
 * Every floor, room and room range must match at least one real room of its hostel, so a typo
 * (room 500 in a hostel whose rooms stop at 324) is refused instead of silently giving no access.
 */
async function assertAssignmentsExist(conn, items, hostelNames) {
  const scoped = items.filter((i) => i.scopeType !== 'hostel');
  if (!scoped.length) return;
  const [rooms] = await conn.query('SELECT hostel_id, room_number, floor FROM rooms WHERE hostel_id IN (?)', [
    [...new Set(scoped.map((i) => i.hostelId))],
  ]);
  const byHostel = new Map();
  for (const r of rooms) {
    if (!byHostel.has(r.hostel_id)) byHostel.set(r.hostel_id, []);
    byHostel.get(r.hostel_id).push(r);
  }
  const problems = [];
  for (const item of scoped) {
    const list = byHostel.get(item.hostelId) || [];
    const where = hostelNames.get(item.hostelId);
    if (item.scopeType === 'floor' && !list.some((r) => Number(r.floor) === item.floor)) {
      problems.push(`${where} has no rooms on floor ${item.floor}`);
    }
    if (item.scopeType === 'room' && !list.some((r) => r.room_number.toUpperCase() === item.roomNumber.toUpperCase())) {
      problems.push(`Room ${item.roomNumber} does not exist in ${where}`);
    }
    if (
      item.scopeType === 'room_range' &&
      !list.some((r) => roomInRange(r.room_number, item.roomStart, item.roomEnd))
    ) {
      problems.push(`${where} has no rooms from ${item.roomStart} to ${item.roomEnd}`);
    }
  }
  if (problems.length) {
    throw AppError.badRequest(
      `${problems.slice(0, 5).join('. ')}${problems.length > 5 ? ` (and ${problems.length - 5} more)` : ''}.`,
      {
        assignments: problems.join('; '),
      },
    );
  }
}

/** Replaces a warden's hostels/floors/rooms. Only hostels of the warden's own gender may be assigned. */
async function replaceAssignments(conn, user, wardenId, input, wardenGender) {
  const items = normaliseAssignmentItems(input);
  const uniqueHostelIds = [...new Set(items.map((i) => i.hostelId))];
  const hostelOrgMap = new Map();
  if (uniqueHostelIds.length) {
    const scope = hostelScope(user, 'h');
    const [owned] = await conn.query(
      `SELECT h.id, h.organisation_id, h.gender, h.name FROM hostels h WHERE ${scope.sql} AND h.id IN (?)`,
      [...scope.params, uniqueHostelIds],
    );
    if (owned.length !== uniqueHostelIds.length) {
      throw AppError.badRequest('One or more hostels do not exist', { hostelIds: 'Unknown hostel selected' });
    }
    const otherGender = owned.filter((h) => h.gender !== wardenGender);
    if (otherGender.length) {
      throw AppError.badRequest(
        `A ${wardenGender} warden can only be assigned to ${wardenGender} hostels (${otherGender.map((h) => h.name).join(', ')})`,
        { hostelIds: 'Hostel gender does not match the warden' },
      );
    }
    for (const h of owned) hostelOrgMap.set(h.id, h.organisation_id);
    await assertAssignmentsExist(conn, items, new Map(owned.map((h) => [h.id, h.name])));
  }
  await conn.query('DELETE FROM warden_assignments WHERE user_id = ?', [wardenId]);
  await conn.query('DELETE FROM hostel_wardens WHERE user_id = ?', [wardenId]);
  if (items.length) {
    await conn.query(
      'INSERT INTO warden_assignments (organisation_id, user_id, hostel_id, scope_type, floor, room_start, room_end, room_number) VALUES ?',
      [
        items.map((i) => [
          hostelOrgMap.get(i.hostelId) || user.organisationId,
          wardenId,
          i.hostelId,
          i.scopeType,
          i.floor,
          i.roomStart,
          i.roomEnd,
          i.roomNumber,
        ]),
      ],
    );
    await conn.query('INSERT INTO hostel_wardens (organisation_id, hostel_id, user_id) VALUES ?', [
      uniqueHostelIds.map((h) => [hostelOrgMap.get(h) || user.organisationId, h, wardenId]),
    ]);
  }
}

async function create(user, body) {
  const managedGender = getManagedGender(user);
  if (managedGender && body.gender !== managedGender) {
    throw AppError.forbidden(`You can only create ${managedGender} wardens`);
  }
  await assertRoleSideEnabled(user.organisationId, 'warden', body.gender);
  const hash = await bcrypt.hash(body.password, env.BCRYPT_ROUNDS);
  const phone = phoneColumns(body.phone ?? null);
  const id = await withTransaction(async (conn) => {
    // Admin-set password: the warden chooses their own at the first sign-in.
    const [result] = await conn
      .query(
        `INSERT INTO users (organisation_id, name, email, password_hash, must_change_password, role, gender, phone, phone_hash)
         VALUES (?, ?, ?, ?, 1, 'warden', ?, ?, ?)`,
        [user.organisationId, body.name, body.email, hash, body.gender, phone.phone, phone.phone_hash],
      )
      .catch((err) => {
        if (err.code === 'ER_DUP_ENTRY')
          throw AppError.conflict('A user with this email already exists', { email: 'Email already in use' });
        throw err;
      });
    await replaceAssignments(conn, user, result.insertId, body, body.gender);
    await logAudit(
      {
        organisationId: user.organisationId,
        userId: user.id,
        action: 'create',
        entity: 'wardens',
        entityId: result.insertId,
      },
      conn,
    );
    return result.insertId;
  });
  return getById(user, id);
}

async function update(user, id, body) {
  const warden = await getById(user, id);
  const managedGender = getManagedGender(user);
  if (managedGender && body.gender && body.gender !== managedGender) {
    throw AppError.forbidden(`You can only manage ${managedGender} wardens`);
  }
  if (body.gender && body.gender !== warden.gender && warden.assignments?.length) {
    throw AppError.conflict('Remove the hostel assignments before changing the gender of this warden', {
      gender: 'Warden is assigned to hostels of the current gender',
    });
  }
  const activeAfter = body.isActive ?? warden.isActive;
  const genderAfter = body.gender ?? warden.gender;
  if (activeAfter && (body.isActive === true || genderAfter !== warden.gender)) {
    await assertRoleSideEnabled(user.organisationId, 'warden', genderAfter);
  }
  const sets = [];
  const params = [];
  for (const [key, column] of [
    ['name', 'name'],
    ['gender', 'gender'],
    ['isActive', 'is_active'],
  ]) {
    if (body[key] !== undefined) {
      sets.push(`${column} = ?`);
      params.push(body[key]);
    }
  }
  if (body.phone !== undefined) {
    const phone = phoneColumns(body.phone);
    sets.push('phone = ?', 'phone_hash = ?');
    params.push(phone.phone, phone.phone_hash);
  }
  if (body.password) {
    sets.push('password_hash = ?', 'must_change_password = 1');
    params.push(await bcrypt.hash(body.password, env.BCRYPT_ROUNDS));
  }
  if (sets.length) {
    await pool.query(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
    if (body.isActive === false || body.password) {
      await revokeUserSessions(id, body.password ? 'password_reset' : 'account_disabled');
    }
    await logAudit({
      organisationId: user.organisationId,
      userId: user.id,
      action: 'update',
      entity: 'wardens',
      entityId: id,
    });
  }
  return getById(user, id);
}

async function assignHostels(user, id, input) {
  const warden = await getById(user, id);
  await withTransaction(async (conn) => {
    await replaceAssignments(conn, user, id, input, warden.gender);
    await logAudit(
      {
        organisationId: user.organisationId,
        userId: user.id,
        action: 'assign_hostels',
        entity: 'wardens',
        entityId: id,
        meta: input,
      },
      conn,
    );
  });
  return getById(user, id);
}

async function remove(user, id) {
  const warden = await getById(user, id);
  await pool.query("DELETE FROM users WHERE id = ? AND organisation_id = ? AND role = 'warden'", [
    id,
    user.organisationId,
  ]);
  await logAudit({
    organisationId: user.organisationId,
    userId: user.id,
    action: 'delete',
    entity: 'wardens',
    entityId: id,
    meta: { email: warden.email },
  });
}

/** CSV import: name, email, gender, phone, hostel_codes ("BH1;BH2"). Everyone gets `defaultPassword`. */
async function importCsv(user, { csv, defaultPassword }) {
  const { rows, errors } = parseImport(csv, { required: ['name', 'email', 'gender'], rowSchema: wardenImportRow });
  checkDuplicates(rows, errors, 'email', (r) => r.email);

  const scope = hostelScope(user, 'h');
  const [hostels] = await pool.query(
    `SELECT h.id, h.code, h.gender, h.organisation_id FROM hostels h WHERE ${scope.sql}`,
    scope.params,
  );
  const hostelByCode = new Map(hostels.map((h) => [h.code.toUpperCase(), h]));
  const managedGender = getManagedGender(user);
  if (managedGender) {
    for (const r of rows) {
      if (r.gender !== managedGender)
        addRowError(errors, r.line, 'gender', `You can only import ${managedGender} wardens`);
    }
  }
  const wardenSides = (await roleSidesOf(user.organisationId)).warden;
  for (const r of rows) {
    if (r.gender && !wardenSides.includes(r.gender)) {
      addRowError(errors, r.line, 'gender', `Wardens are not enabled for ${SIDE_LABELS[r.gender]}`);
    }
  }
  if (rows.length) {
    const [existing] = await pool.query('SELECT email FROM users WHERE email IN (?)', [rows.map((r) => r.email)]);
    const taken = new Set(existing.map((e) => e.email.toLowerCase()));
    for (const r of rows) {
      if (taken.has(r.email)) addRowError(errors, r.line, 'email', 'Email already in use');
      const unknown = r.hostel_codes.filter((c) => !hostelByCode.has(c));
      if (unknown.length) addRowError(errors, r.line, 'hostel_codes', `Unknown hostel code(s): ${unknown.join(', ')}`);
      const mismatched = r.hostel_codes.filter((c) => hostelByCode.get(c) && hostelByCode.get(c).gender !== r.gender);
      if (mismatched.length) {
        addRowError(errors, r.line, 'hostel_codes', `Not ${r.gender} hostel(s): ${mismatched.join(', ')}`);
      }
    }
  }
  failIfErrors(errors);

  const hash = await bcrypt.hash(defaultPassword, env.BCRYPT_ROUNDS);
  await withTransaction(async (conn) => {
    for (const r of rows) {
      const phone = phoneColumns(r.phone ?? null);
      const [result] = await conn.query(
        `INSERT INTO users (organisation_id, name, email, password_hash, must_change_password, role, gender, phone, phone_hash)
         VALUES (?, ?, ?, ?, 1, 'warden', ?, ?, ?)`,
        [user.organisationId, r.name, r.email, hash, r.gender, phone.phone, phone.phone_hash],
      );
      const uniqueHostels = [
        ...new Map(
          r.hostel_codes.map((c) => {
            const h = hostelByCode.get(c);
            return [h.id, h];
          }),
        ).values(),
      ];
      if (uniqueHostels.length) {
        await conn.query('INSERT INTO hostel_wardens (organisation_id, hostel_id, user_id) VALUES ?', [
          uniqueHostels.map((h) => [h.organisation_id, h.id, result.insertId]),
        ]);
        await conn.query('INSERT INTO warden_assignments (organisation_id, user_id, hostel_id, scope_type) VALUES ?', [
          uniqueHostels.map((h) => [h.organisation_id, result.insertId, h.id, 'hostel']),
        ]);
      }
    }
    await logAudit(
      {
        organisationId: user.organisationId,
        userId: user.id,
        action: 'import',
        entity: 'wardens',
        meta: { count: rows.length },
      },
      conn,
    );
  });
  return { imported: rows.length };
}

module.exports = {
  list,
  getById,
  create,
  update,
  assignHostels,
  remove,
  importCsv,
  fetchAssignmentsMap,
  formatAssignmentSummary,
};
