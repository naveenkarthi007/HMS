/**
 * Mess managers and caretakers: organisation staff stored in `users` (role + organisation_id), managed by the
 * org admin. Each works on one hostel side (users.hostel_gender: male = boys' hostels, female = girls' hostels),
 * which can only be given out while the super admin has switched the role on for that side.
 * Caretakers also have assignments (caretaker_assignments): whole hostels, floors, room ranges or single rooms of
 * their side.
 */
const bcrypt = require('bcrypt');
const env = require('../../config/env');
const { pool, withTransaction } = require('../../config/db');
const AppError = require('../../utils/AppError');
const { getPagination, getSort, Where } = require('../../utils/pagination');
const { CARETAKER } = require('../../utils/roles');
const { roleSidesOf, assertRoleSideEnabled } = require('../../utils/roleSwitches');
const { phoneColumns, searchClause, decryptFields, USER_CONTACT_FIELDS } = require('../../utils/personalData');
const { logAudit } = require('../audit/service');
const { revokeUserSessions } = require('../auth/sessions');

const ROLE_INFO = {
  mess_manager: { label: 'Mess manager', entity: 'mess_managers' },
  caretaker: { label: 'Caretaker', entity: 'caretakers' },
  security: { label: 'Security account', entity: 'security_staff' },
};

const SORTS = {
  name: 'u.name',
  email: 'u.email',
  hostelGender: 'u.hostel_gender',
  createdAt: 'u.created_at',
  lastLoginAt: 'u.last_login_at',
};

const SELECT = `
  SELECT u.id, u.name, u.email, u.role, u.gender, u.hostel_gender AS hostelGender, u.phone, u.is_active AS isActive,
         u.last_login_at AS lastLoginAt, u.created_at AS createdAt
    FROM users u`;

function formatCaretakerSummary(assignments) {
  const byHostel = new Map();
  for (const a of assignments) {
    if (!byHostel.has(a.hostelId)) byHostel.set(a.hostelId, { name: a.hostelName, full: false, parts: [] });
    const entry = byHostel.get(a.hostelId);
    if (a.scopeType === 'hostel') entry.full = true;
    else if (a.scopeType === 'floor') entry.parts.push(`Floor ${a.floor}`);
    else if (a.scopeType === 'room_range') entry.parts.push(`Rooms ${a.roomStart}–${a.roomEnd}`);
    else entry.parts.push(`Room ${a.roomNumber}`);
  }
  return [...byHostel.values()]
    .map((h) => (h.full ? `${h.name} (All)` : `${h.name} (${h.parts.join(', ')})`))
    .join('; ');
}

async function fetchCaretakerAssignments(userIds, conn = pool) {
  const map = new Map();
  if (!userIds.length) return map;
  const [rows] = await conn.query(
    `SELECT ca.id, ca.user_id AS userId, ca.hostel_id AS hostelId, h.name AS hostelName, h.code AS hostelCode,
            ca.scope_type AS scopeType, ca.floor, ca.room_start AS roomStart, ca.room_end AS roomEnd,
            ca.room_number AS roomNumber
       FROM caretaker_assignments ca
       JOIN hostels h ON h.id = ca.hostel_id
      WHERE ca.user_id IN (?)
      ORDER BY h.name, FIELD(ca.scope_type, 'hostel', 'floor', 'room_range', 'room'), ca.floor, ca.room_start, ca.room_number`,
    [userIds],
  );
  for (const r of rows) {
    if (!map.has(r.userId)) map.set(r.userId, []);
    map.get(r.userId).push(r);
  }
  return map;
}

function normalise(row, assignments) {
  if (!row) return row;
  const base = { ...decryptFields(row, USER_CONTACT_FIELDS), isActive: Boolean(row.isActive) };
  if (row.role !== CARETAKER) return base;
  const list = assignments || [];
  return { ...base, assignments: list, assignmentSummary: formatCaretakerSummary(list) };
}

const isNumeric = (v) => /^\d+$/.test(v);

/** Same rule as the SQL match: numeric ranges compare as numbers, others alphabetically. */
function roomInRange(roomNumber, start, end) {
  if (isNumeric(start) && isNumeric(end)) {
    return isNumeric(roomNumber) && Number(roomNumber) >= Number(start) && Number(roomNumber) <= Number(end);
  }
  const value = roomNumber.toUpperCase();
  return value >= start.toUpperCase() && value <= end.toUpperCase();
}

/** De-duplicated assignment items from the request body; ranges are stored low-to-high. */
function normaliseItems(input = []) {
  const seen = new Set();
  const items = [];
  for (const item of input) {
    const scopeType = item.scopeType || 'hostel';
    const floor = scopeType === 'floor' ? Number(item.floor) : null;
    const roomNumber = scopeType === 'room' ? String(item.roomNumber).trim().toUpperCase() : null;
    let roomStart = scopeType === 'room_range' ? String(item.roomStart).trim().toUpperCase() : null;
    let roomEnd = scopeType === 'room_range' ? String(item.roomEnd).trim().toUpperCase() : null;
    if (scopeType === 'room_range') {
      const reversed =
        isNumeric(roomStart) && isNumeric(roomEnd) ? Number(roomStart) > Number(roomEnd) : roomStart > roomEnd;
      if (reversed) [roomStart, roomEnd] = [roomEnd, roomStart];
    }
    const key = `${item.hostelId}|${scopeType}|${floor ?? ''}|${roomStart ?? ''}|${roomEnd ?? ''}|${roomNumber ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({ hostelId: Number(item.hostelId), scopeType, floor, roomStart, roomEnd, roomNumber });
  }
  return items;
}

/**
 * Replaces a caretaker's assignments. Only active hostels of the organisation on the caretaker's side may be
 * used, and every floor or room must exist, so a typo is refused instead of silently giving no access.
 */
async function replaceAssignments(conn, organisationId, caretakerId, input, side) {
  const items = normaliseItems(input);
  await conn.query('DELETE FROM caretaker_assignments WHERE user_id = ?', [caretakerId]);
  if (!items.length) return;
  const hostelIds = [...new Set(items.map((i) => i.hostelId))];
  const [hostels] = await conn.query('SELECT id, name, gender FROM hostels WHERE organisation_id = ? AND id IN (?)', [
    organisationId,
    hostelIds,
  ]);
  if (hostels.length !== hostelIds.length) {
    throw AppError.badRequest('One or more hostels do not exist', { assignments: 'Unknown hostel selected' });
  }
  const wrongSide = hostels.filter((h) => h.gender !== side);
  if (wrongSide.length) {
    const sideName = side === 'male' ? 'boys’' : 'girls’';
    throw AppError.badRequest(
      `This caretaker works on ${sideName} hostels only (${wrongSide.map((h) => h.name).join(', ')})`,
      { assignments: 'Hostel is on the other side' },
    );
  }
  const names = new Map(hostels.map((h) => [h.id, h.name]));
  const [rooms] = await conn.query('SELECT hostel_id, floor, room_number FROM rooms WHERE hostel_id IN (?)', [
    hostelIds,
  ]);
  const problems = [];
  for (const item of items) {
    const list = rooms.filter((r) => r.hostel_id === item.hostelId);
    if (item.scopeType === 'floor' && !list.some((r) => Number(r.floor) === item.floor)) {
      problems.push(`${names.get(item.hostelId)} has no rooms on floor ${item.floor}`);
    }
    if (item.scopeType === 'room' && !list.some((r) => r.room_number.toUpperCase() === item.roomNumber)) {
      problems.push(`Room ${item.roomNumber} does not exist in ${names.get(item.hostelId)}`);
    }
    if (
      item.scopeType === 'room_range' &&
      !list.some((r) => roomInRange(r.room_number, item.roomStart, item.roomEnd))
    ) {
      problems.push(`${names.get(item.hostelId)} has no rooms from ${item.roomStart} to ${item.roomEnd}`);
    }
  }
  if (problems.length) {
    throw AppError.badRequest(`${problems.slice(0, 5).join('. ')}.`, { assignments: problems.join('; ') });
  }
  await conn.query(
    `INSERT INTO caretaker_assignments
       (organisation_id, user_id, hostel_id, scope_type, floor, room_start, room_end, room_number) VALUES ?`,
    [
      items.map((i) => [
        organisationId,
        caretakerId,
        i.hostelId,
        i.scopeType,
        i.floor,
        i.roomStart,
        i.roomEnd,
        i.roomNumber,
      ]),
    ],
  );
}

function createService(role) {
  const info = ROLE_INFO[role];
  if (!info) throw new Error(`Unknown support role ${role}`);
  const isCaretaker = role === CARETAKER;

  async function withAssignments(rows) {
    if (!isCaretaker) return rows.map((r) => normalise(r));
    const map = await fetchCaretakerAssignments(rows.map((r) => r.id));
    return rows.map((r) => normalise(r, map.get(r.id)));
  }

  async function list(user, query) {
    const pagination = getPagination(query);
    const where = new Where().add('u.role = ? AND u.organisation_id = ?', role, user.organisationId);
    if (query.search) {
      const search = searchClause(query.search, ['u.name', 'u.email']);
      where.add(search.sql, ...search.params);
    }
    where.addIf(query.gender, 'u.gender = ?', query.gender);
    where.addIf(query.hostelGender, 'u.hostel_gender = ?', query.hostelGender);
    if (query.status) where.add('u.is_active = ?', query.status === 'active' ? 1 : 0);

    const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM users u ${where.toSql()}`, where.params);
    const [rows] = await pool.query(
      `${SELECT} ${where.toSql()} ORDER BY ${getSort(query.sort, SORTS, 'u.name ASC')} LIMIT ? OFFSET ?`,
      [...where.params, pagination.limit, pagination.offset],
    );
    // Roles without switches (Security) are always on.
    const enabledSides = (await roleSidesOf(user.organisationId))[role] ?? ['male', 'female'];
    return {
      rows: await withAssignments(rows),
      total,
      pagination,
      roleEnabled: enabledSides.length > 0,
      enabledSides,
    };
  }

  async function getById(user, id, conn = pool) {
    const [rows] = await conn.query(`${SELECT} WHERE u.id = ? AND u.role = ? AND u.organisation_id = ?`, [
      id,
      role,
      user.organisationId,
    ]);
    if (!rows[0]) throw AppError.notFound(`${info.label} not found`);
    return (await withAssignments(rows))[0];
  }

  async function create(user, body) {
    await assertRoleSideEnabled(user.organisationId, role, body.hostelGender);
    const hash = await bcrypt.hash(body.password, env.BCRYPT_ROUNDS);
    const phone = phoneColumns(body.phone ?? null);
    const id = await withTransaction(async (conn) => {
      // Admin-set password: the user chooses their own at the first sign-in.
      const [result] = await conn
        .query(
          `INSERT INTO users (organisation_id, name, email, password_hash, must_change_password, role, gender,
                              hostel_gender, phone, phone_hash)
           VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`,
          [
            user.organisationId,
            body.name,
            body.email,
            hash,
            role,
            body.gender ?? null,
            body.hostelGender ?? null,
            phone.phone,
            phone.phone_hash,
          ],
        )
        .catch((err) => {
          if (err.code === 'ER_DUP_ENTRY') {
            throw AppError.conflict('A user with this email already exists', { email: 'Email already in use' });
          }
          throw err;
        });
      if (isCaretaker && body.assignments) {
        await replaceAssignments(conn, user.organisationId, result.insertId, body.assignments, body.hostelGender);
      }
      await logAudit(
        {
          organisationId: user.organisationId,
          userId: user.id,
          action: 'create',
          entity: info.entity,
          entityId: result.insertId,
        },
        conn,
      );
      return result.insertId;
    });
    return getById(user, id);
  }

  async function update(user, id, body) {
    const before = await getById(user, id);
    const side = body.hostelGender || before.hostelGender;
    const sideChanged = Boolean(body.hostelGender && body.hostelGender !== before.hostelGender);
    // Re-activating someone or moving them to another side hands the role out again, so it must be switched on.
    if (body.isActive === true || (sideChanged && before.isActive && body.isActive !== false)) {
      await assertRoleSideEnabled(user.organisationId, role, side);
    }
    if (isCaretaker && sideChanged && !body.assignments && before.assignments.length) {
      throw AppError.conflict('Remove the hostel assignments before moving this caretaker to the other side', {
        hostelGender: 'Caretaker is assigned to hostels of the current side',
      });
    }
    const sets = [];
    const params = [];
    for (const [key, column] of [
      ['name', 'name'],
      ['gender', 'gender'],
      ['hostelGender', 'hostel_gender'],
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
    const changesAssignments = isCaretaker && body.assignments !== undefined;
    if (sets.length || changesAssignments) {
      await withTransaction(async (conn) => {
        if (sets.length) {
          await conn.query(`UPDATE users SET ${sets.join(', ')} WHERE id = ? AND organisation_id = ? AND role = ?`, [
            ...params,
            id,
            user.organisationId,
            role,
          ]);
        }
        if (changesAssignments) await replaceAssignments(conn, user.organisationId, id, body.assignments, side);
        await logAudit(
          {
            organisationId: user.organisationId,
            userId: user.id,
            action: 'update',
            entity: info.entity,
            entityId: id,
          },
          conn,
        );
      });
      if (body.isActive === false || body.password || sideChanged) {
        await revokeUserSessions(id, body.password ? 'password_reset' : 'account_changed');
      }
    }
    return getById(user, id);
  }

  async function remove(user, id) {
    const staff = await getById(user, id);
    await pool.query('DELETE FROM users WHERE id = ? AND organisation_id = ? AND role = ?', [
      id,
      user.organisationId,
      role,
    ]);
    await logAudit({
      organisationId: user.organisationId,
      userId: user.id,
      action: 'delete',
      entity: info.entity,
      entityId: id,
      meta: { email: staff.email },
    });
  }

  return { list, getById, create, update, remove };
}

module.exports = { createService, fetchCaretakerAssignments, formatCaretakerSummary, ROLE_INFO };
