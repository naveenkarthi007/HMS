const bcrypt = require('bcrypt');
const env = require('../../config/env');
const { pool } = require('../../config/db');
const AppError = require('../../utils/AppError');
const { getPagination, getSort, Where } = require('../../utils/pagination');
const { MANAGER_GENDER, MANAGER_ROLES } = require('../../utils/roles');
const { assertRoleSideEnabled } = require('../../utils/roleSwitches');
const { phoneColumns, searchClause, decryptFields, USER_CONTACT_FIELDS } = require('../../utils/personalData');
const { logAudit } = require('../audit/service');
const { revokeUserSessions } = require('../auth/sessions');

const SORTS = { name: 'u.name', email: 'u.email', role: 'u.role', createdAt: 'u.created_at' };

const SELECT = `
  SELECT u.id, u.name, u.email, u.role, u.gender, u.phone, u.is_active AS isActive,
         u.last_login_at AS lastLoginAt, u.created_at AS createdAt
    FROM users u`;

function normalise(row) {
  return row && { ...decryptFields(row, USER_CONTACT_FIELDS), isActive: Boolean(row.isActive) };
}

async function list(user, query) {
  const pagination = getPagination(query);
  const where = new Where().add('u.role IN (?)', MANAGER_ROLES);
  if (user.role !== 'super_admin') where.add('u.organisation_id = ?', user.organisationId);
  if (query.search) {
    const search = searchClause(query.search, ['u.name', 'u.email']);
    where.add(search.sql, ...search.params);
  }
  where.addIf(query.role, 'u.role = ?', query.role);
  where.addIf(query.gender, 'u.gender = ?', query.gender);
  if (query.status) where.add('u.is_active = ?', query.status === 'active' ? 1 : 0);

  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM users u ${where.toSql()}`, where.params);
  const [rows] = await pool.query(
    `${SELECT} ${where.toSql()} ORDER BY ${getSort(query.sort, SORTS, 'u.role ASC, u.name ASC')} LIMIT ? OFFSET ?`,
    [...where.params, pagination.limit, pagination.offset],
  );
  return { rows: rows.map(normalise), total, pagination };
}

async function getById(user, id) {
  const where = new Where().add('u.id = ? AND u.role IN (?)', id, MANAGER_ROLES);
  if (user.role !== 'super_admin') where.add('u.organisation_id = ?', user.organisationId);
  const [rows] = await pool.query(`${SELECT} ${where.toSql()}`, where.params);
  if (!rows[0]) throw AppError.notFound('Hostel manager not found');
  return normalise(rows[0]);
}

async function create(user, body) {
  await assertRoleSideEnabled(user.organisationId, body.role);
  const hash = await bcrypt.hash(body.password, env.BCRYPT_ROUNDS);
  const gender = MANAGER_GENDER[body.role];
  const phone = phoneColumns(body.phone ?? null);
  // Admin-set password: the manager chooses their own at the first sign-in.
  const [result] = await pool
    .query(
      `INSERT INTO users (organisation_id, name, email, password_hash, must_change_password, role, gender, phone, phone_hash)
       VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?)`,
      [user.organisationId, body.name, body.email, hash, body.role, gender, phone.phone, phone.phone_hash],
    )
    .catch((err) => {
      if (err.code === 'ER_DUP_ENTRY') {
        throw AppError.conflict('A user with this email already exists', { email: 'Email already in use' });
      }
      throw err;
    });

  await logAudit({
    organisationId: user.organisationId,
    userId: user.id,
    action: 'create',
    entity: 'hostel_managers',
    entityId: result.insertId,
    meta: { role: body.role },
  });
  return getById(user, result.insertId);
}

async function update(user, id, body) {
  const before = await getById(user, id);
  // Re-activating a manager, or moving them to the other role, needs that role switched on.
  const roleAfter = body.role ?? before.role;
  const activeAfter = body.isActive ?? before.isActive;
  if (activeAfter && (body.isActive === true || roleAfter !== before.role)) {
    await assertRoleSideEnabled(before.organisationId ?? user.organisationId, roleAfter);
  }
  const sets = [];
  const params = [];
  for (const [key, column] of [
    ['name', 'name'],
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
  if (body.role !== undefined) {
    sets.push('role = ?', 'gender = ?');
    params.push(body.role, MANAGER_GENDER[body.role]);
  }
  if (body.password) {
    sets.push('password_hash = ?', 'must_change_password = 1');
    params.push(await bcrypt.hash(body.password, env.BCRYPT_ROUNDS));
  }
  if (sets.length) {
    await pool.query(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
    if (body.isActive === false || body.password || body.role !== undefined) {
      await revokeUserSessions(id, body.password ? 'password_reset' : 'account_changed');
    }
    await logAudit({
      organisationId: user.organisationId,
      userId: user.id,
      action: 'update',
      entity: 'hostel_managers',
      entityId: id,
      meta: body.role ? { role: body.role } : undefined,
    });
  }
  return getById(user, id);
}

async function remove(user, id) {
  const manager = await getById(user, id);
  await pool.query('DELETE FROM users WHERE id = ? AND organisation_id = ? AND role IN (?)', [
    id,
    user.organisationId,
    MANAGER_ROLES,
  ]);
  await logAudit({
    organisationId: user.organisationId,
    userId: user.id,
    action: 'delete',
    entity: 'hostel_managers',
    entityId: id,
    meta: { email: manager.email, role: manager.role },
  });
}

module.exports = { list, getById, create, update, remove };
