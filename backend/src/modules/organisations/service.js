const bcrypt = require('bcrypt');
const env = require('../../config/env');
const { pool, withTransaction } = require('../../config/db');
const AppError = require('../../utils/AppError');
const { getPagination, getSort, likeParam, Where } = require('../../utils/pagination');
const { parseImport, addRowError, checkDuplicates, failIfErrors } = require('../../utils/importer');
const { logAudit } = require('../audit/service');
const { recheckSessions } = require('../../live/events');
const { revokeUserSessions } = require('../auth/sessions');
const { phoneColumns, decryptFields, USER_CONTACT_FIELDS } = require('../../utils/personalData');
const { organisationImportRow } = require('./validation');
const { logoVersion } = require('./logo');
const {
  ROLE_SIDE_COLUMNS,
  ROLE_TOGGLE_COLUMNS,
  MANAGER_GENDER,
  toggleSelect,
  enabledRoles,
  enabledRoleSides,
} = require('../../utils/roles');

const SORTS = { name: 'o.name', code: 'o.code', createdAt: 'o.created_at' };

const SELECT = `
  SELECT o.id, o.name, o.code, o.address, o.contact_email AS contactEmail, o.contact_phone AS contactPhone,
         o.is_active AS isActive, ${toggleSelect('o')},
         o.logo_updated_at AS logoUpdatedAt, o.created_at AS createdAt, o.updated_at AS updatedAt,
         (SELECT COUNT(*) FROM hostels h WHERE h.organisation_id = o.id) AS hostelCount,
         (SELECT COUNT(*) FROM students s WHERE s.organisation_id = o.id) AS studentCount,
         (SELECT COUNT(*) FROM users u WHERE u.organisation_id = o.id AND u.role = 'org_admin') AS adminCount,
         (SELECT COUNT(*) FROM users u WHERE u.organisation_id = o.id AND u.role = 'mess_manager') AS messManagerCount,
         (SELECT COUNT(*) FROM users u WHERE u.organisation_id = o.id AND u.role = 'caretaker') AS caretakerCount,
         (SELECT COUNT(*) FROM users u WHERE u.organisation_id = o.id AND u.role = 'security') AS securityCount
    FROM organisations o`;

/** `{ warden: { male: true, female: false }, ... }` from the switch columns of an organisation row. */
function roleTogglesOf(row) {
  return Object.fromEntries(
    Object.entries(ROLE_SIDE_COLUMNS).map(([role, sides]) => [
      role,
      Object.fromEntries(Object.entries(sides).map(([side, column]) => [side, Boolean(row[column])])),
    ]),
  );
}

/** `[column, value]` pairs for the switches present in a (partial) `roleToggles` body. */
function toggleAssignments(roleToggles = {}) {
  const pairs = [];
  for (const [role, sides] of Object.entries(roleToggles || {})) {
    for (const [side, value] of Object.entries(sides || {})) {
      const column = ROLE_SIDE_COLUMNS[role]?.[side];
      if (column && value !== undefined) pairs.push([column, Boolean(value)]);
    }
  }
  return pairs;
}

function normalise(row) {
  if (!row) return row;
  const { logoUpdatedAt, ...rest } = row;
  for (const column of ROLE_TOGGLE_COLUMNS) delete rest[column];
  return {
    ...rest,
    isActive: Boolean(row.isActive),
    roleToggles: roleTogglesOf(row),
    roleSides: enabledRoleSides(row),
    enabledRoles: enabledRoles(row),
    logoVersion: logoVersion(logoUpdatedAt),
  };
}

async function list(query) {
  const pagination = getPagination(query);
  const where = new Where();
  if (query.search) {
    const like = likeParam(query.search);
    where.add('(o.name LIKE ? OR o.code LIKE ? OR o.contact_email LIKE ?)', like, like, like);
  }
  if (query.status) where.add('o.is_active = ?', query.status === 'active' ? 1 : 0);

  const [[{ total }]] = await pool.query(
    `SELECT COUNT(*) AS total FROM organisations o ${where.toSql()}`,
    where.params,
  );
  const [rows] = await pool.query(
    `${SELECT} ${where.toSql()} ORDER BY ${getSort(query.sort, SORTS, 'o.name ASC')} LIMIT ? OFFSET ?`,
    [...where.params, pagination.limit, pagination.offset],
  );
  return { rows: rows.map(normalise), total, pagination };
}

async function getById(id) {
  const [rows] = await pool.query(`${SELECT} WHERE o.id = ?`, [id]);
  if (!rows[0]) throw AppError.notFound('Organisation not found');
  return normalise(rows[0]);
}

async function create(user, body) {
  // Switches not given keep their column defaults (hostel managers and wardens on, the others off).
  const toggles = toggleAssignments(body.roleToggles);
  const columns = [
    'name',
    'code',
    'address',
    'contact_email',
    'contact_phone',
    'is_active',
    ...toggles.map(([c]) => c),
  ];
  const [result] = await pool.query(
    `INSERT INTO organisations (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
    [
      body.name,
      body.code,
      body.address ?? null,
      body.contactEmail ?? null,
      body.contactPhone ?? null,
      body.isActive ?? true,
      ...toggles.map(([, v]) => v),
    ],
  );
  await logAudit({
    organisationId: result.insertId,
    userId: user.id,
    action: 'create',
    entity: 'organisations',
    entityId: result.insertId,
  });
  return getById(result.insertId);
}

async function update(user, id, body) {
  const before = await getById(id);
  const map = {
    name: 'name',
    code: 'code',
    address: 'address',
    contactEmail: 'contact_email',
    contactPhone: 'contact_phone',
    isActive: 'is_active',
  };
  const sets = [];
  const params = [];
  for (const [key, column] of Object.entries(map)) {
    if (body[key] !== undefined) {
      sets.push(`${column} = ?`);
      params.push(body[key]);
    }
  }
  for (const [column, value] of toggleAssignments(body.roleToggles)) {
    sets.push(`${column} = ?`);
    params.push(value);
  }
  if (sets.length) {
    await pool.query(`UPDATE organisations SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
    await signOutDisabledRoles(id, before.roleToggles, body.roleToggles);
    // Deactivating an organisation does not revoke its sessions (every request checks it): drop live sockets now.
    recheckSessions({ organisationId: id });
    await logAudit({
      organisationId: id,
      userId: user.id,
      action: 'update',
      entity: 'organisations',
      entityId: id,
      meta: body,
    });
  }
  return getById(id);
}

/** Which users of a role work on one side: hostel managers by role, wardens by gender, the others by hostel side. */
function sideCondition(role, side) {
  if (MANAGER_GENDER[role]) return { sql: 'role = ?', params: [role] };
  if (role === 'warden') return { sql: "role = 'warden' AND gender = ?", params: [side] };
  return { sql: 'role = ? AND hostel_gender = ?', params: [role, side] };
}

/** A role switched off for a side: those users are signed out at once (sign-in is refused from now on). */
async function signOutDisabledRoles(organisationId, before, changes = {}) {
  for (const [role, sides] of Object.entries(changes || {})) {
    for (const [side, value] of Object.entries(sides || {})) {
      if (value !== false || !before[role]?.[side]) continue;
      const cond = sideCondition(role, side);
      const [users] = await pool.query(`SELECT id FROM users WHERE organisation_id = ? AND ${cond.sql}`, [
        organisationId,
        ...cond.params,
      ]);
      for (const u of users) await revokeUserSessions(u.id, 'role_disabled');
    }
  }
}

async function remove(user, id) {
  const org = await getById(id);
  const staffCount = org.adminCount + org.messManagerCount + org.caretakerCount + org.securityCount;
  if (org.hostelCount > 0 || org.studentCount > 0 || staffCount > 0) {
    throw AppError.conflict('Organisation still has hostels, students or staff. Deactivate it instead.');
  }
  await pool.query('DELETE FROM organisations WHERE id = ?', [id]);
  await logAudit({
    userId: user.id,
    action: 'delete',
    entity: 'organisations',
    entityId: id,
    meta: { name: org.name },
  });
}

async function listAdmins(organisationId) {
  await getById(organisationId);
  const [rows] = await pool.query(
    `SELECT id, name, email, gender, phone, is_active AS isActive, last_login_at AS lastLoginAt, created_at AS createdAt
       FROM users WHERE organisation_id = ? AND role = 'org_admin' ORDER BY name`,
    [organisationId],
  );
  return rows.map((r) => ({ ...decryptFields(r, USER_CONTACT_FIELDS), isActive: Boolean(r.isActive) }));
}

async function createAdmin(user, organisationId, body) {
  await getById(organisationId);
  const hash = await bcrypt.hash(body.password, env.BCRYPT_ROUNDS);
  const phone = phoneColumns(body.phone ?? null);
  // Password chosen by the platform admin: the new admin sets their own at the first sign-in.
  const [result] = await pool
    .query(
      `INSERT INTO users (organisation_id, name, email, password_hash, must_change_password, role, gender, phone, phone_hash)
     VALUES (?, ?, ?, ?, 1, 'org_admin', ?, ?, ?)`,
      [organisationId, body.name, body.email, hash, body.gender ?? null, phone.phone, phone.phone_hash],
    )
    .catch((err) => {
      if (err.code === 'ER_DUP_ENTRY')
        throw AppError.conflict('A user with this email already exists', { email: 'Email already in use' });
      throw err;
    });
  await logAudit({
    organisationId,
    userId: user.id,
    action: 'create',
    entity: 'users',
    entityId: result.insertId,
    meta: { role: 'org_admin' },
  });
  const admins = await listAdmins(organisationId);
  return admins.find((a) => a.id === result.insertId);
}

async function updateAdmin(user, organisationId, adminId, body) {
  const [rows] = await pool.query("SELECT id FROM users WHERE id = ? AND organisation_id = ? AND role = 'org_admin'", [
    adminId,
    organisationId,
  ]);
  if (!rows[0]) throw AppError.notFound('Admin not found');
  const sets = [];
  const params = [];
  if (body.name !== undefined) {
    sets.push('name = ?');
    params.push(body.name);
  }
  if (body.phone !== undefined) {
    const phone = phoneColumns(body.phone);
    sets.push('phone = ?', 'phone_hash = ?');
    params.push(phone.phone, phone.phone_hash);
  }
  if (body.isActive !== undefined) {
    sets.push('is_active = ?');
    params.push(body.isActive);
  }
  if (body.password) {
    sets.push('password_hash = ?', 'must_change_password = 1');
    params.push(await bcrypt.hash(body.password, env.BCRYPT_ROUNDS));
  }
  if (sets.length) {
    await pool.query(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`, [...params, adminId]);
    if (body.isActive === false || body.password) {
      await revokeUserSessions(adminId, body.password ? 'password_reset' : 'account_disabled');
    }
    await logAudit({ organisationId, userId: user.id, action: 'update', entity: 'users', entityId: adminId });
  }
  const admins = await listAdmins(organisationId);
  return admins.find((a) => a.id === adminId);
}

/** CSV import (super admin): name, code, address, contact_email, contact_phone, is_active. */
async function importCsv(user, { csv }) {
  const { rows, errors } = parseImport(csv, { required: ['name', 'code'], rowSchema: organisationImportRow });
  checkDuplicates(rows, errors, 'name', (r) => r.name.toLowerCase());
  checkDuplicates(rows, errors, 'code', (r) => r.code);
  if (rows.length) {
    const [existing] = await pool.query('SELECT name, code FROM organisations WHERE name IN (?) OR code IN (?)', [
      rows.map((r) => r.name),
      rows.map((r) => r.code),
    ]);
    const names = new Set(existing.map((e) => e.name.toLowerCase()));
    const codes = new Set(existing.map((e) => e.code.toUpperCase()));
    for (const r of rows) {
      if (names.has(r.name.toLowerCase())) addRowError(errors, r.line, 'name', 'Organisation name already exists');
      if (codes.has(r.code)) addRowError(errors, r.line, 'code', 'Organisation code already exists');
    }
  }
  failIfErrors(errors);

  await withTransaction(async (conn) => {
    await conn.query(
      'INSERT INTO organisations (name, code, address, contact_email, contact_phone, is_active) VALUES ?',
      [rows.map((r) => [r.name, r.code, r.address, r.contact_email, r.contact_phone ?? null, r.is_active])],
    );
    await logAudit({ userId: user.id, action: 'import', entity: 'organisations', meta: { count: rows.length } }, conn);
  });
  return { imported: rows.length };
}

module.exports = { list, getById, create, update, remove, listAdmins, createAdmin, updateAdmin, importCsv };
