/**
 * Mess managers and caretakers: organisation staff stored in `users` (role + organisation_id), managed by the
 * org admin. A role can only be given out while the super admin has enabled it for the organisation.
 */
const bcrypt = require('bcrypt');
const env = require('../../config/env');
const { pool } = require('../../config/db');
const AppError = require('../../utils/AppError');
const { getPagination, getSort, Where } = require('../../utils/pagination');
const { ROLE_TOGGLE_COLUMN } = require('../../utils/roles');
const { phoneColumns, searchClause, decryptFields, USER_CONTACT_FIELDS } = require('../../utils/personalData');
const { logAudit } = require('../audit/service');
const { revokeUserSessions } = require('../auth/sessions');

const ROLE_INFO = {
  mess_manager: { label: 'Mess manager', entity: 'mess_managers' },
  caretaker: { label: 'Caretaker', entity: 'caretakers' },
};

const SORTS = { name: 'u.name', email: 'u.email', createdAt: 'u.created_at', lastLoginAt: 'u.last_login_at' };

const SELECT = `
  SELECT u.id, u.name, u.email, u.role, u.gender, u.phone, u.is_active AS isActive,
         u.last_login_at AS lastLoginAt, u.created_at AS createdAt
    FROM users u`;

function normalise(row) {
  return row && { ...decryptFields(row, USER_CONTACT_FIELDS), isActive: Boolean(row.isActive) };
}

/** Whether the super admin has enabled `role` for the organisation. */
async function isRoleEnabled(organisationId, role) {
  const column = ROLE_TOGGLE_COLUMN[role];
  const [rows] = await pool.query(`SELECT ${column} AS enabled FROM organisations WHERE id = ?`, [organisationId]);
  return Boolean(rows[0]?.enabled);
}

async function assertRoleEnabled(organisationId, role) {
  if (!(await isRoleEnabled(organisationId, role))) {
    throw new AppError(
      403,
      'ROLE_DISABLED',
      `The ${ROLE_INFO[role].label.toLowerCase()} role is not enabled for this organisation`,
    );
  }
}

function createService(role) {
  const info = ROLE_INFO[role];
  if (!info) throw new Error(`Unknown support role ${role}`);

  async function list(user, query) {
    const pagination = getPagination(query);
    const where = new Where().add('u.role = ? AND u.organisation_id = ?', role, user.organisationId);
    if (query.search) {
      const search = searchClause(query.search, ['u.name', 'u.email']);
      where.add(search.sql, ...search.params);
    }
    where.addIf(query.gender, 'u.gender = ?', query.gender);
    if (query.status) where.add('u.is_active = ?', query.status === 'active' ? 1 : 0);

    const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM users u ${where.toSql()}`, where.params);
    const [rows] = await pool.query(
      `${SELECT} ${where.toSql()} ORDER BY ${getSort(query.sort, SORTS, 'u.name ASC')} LIMIT ? OFFSET ?`,
      [...where.params, pagination.limit, pagination.offset],
    );
    return {
      rows: rows.map(normalise),
      total,
      pagination,
      roleEnabled: await isRoleEnabled(user.organisationId, role),
    };
  }

  async function getById(user, id) {
    const [rows] = await pool.query(`${SELECT} WHERE u.id = ? AND u.role = ? AND u.organisation_id = ?`, [
      id,
      role,
      user.organisationId,
    ]);
    if (!rows[0]) throw AppError.notFound(`${info.label} not found`);
    return normalise(rows[0]);
  }

  async function create(user, body) {
    await assertRoleEnabled(user.organisationId, role);
    const hash = await bcrypt.hash(body.password, env.BCRYPT_ROUNDS);
    const phone = phoneColumns(body.phone ?? null);
    // Admin-set password: the user chooses their own at the first sign-in.
    const [result] = await pool
      .query(
        `INSERT INTO users (organisation_id, name, email, password_hash, must_change_password, role, gender, phone, phone_hash)
         VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?)`,
        [user.organisationId, body.name, body.email, hash, role, body.gender ?? null, phone.phone, phone.phone_hash],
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
      entity: info.entity,
      entityId: result.insertId,
    });
    return getById(user, result.insertId);
  }

  async function update(user, id, body) {
    await getById(user, id);
    // Re-activating someone hands the role out again, so it must be enabled; other edits stay possible.
    if (body.isActive === true) await assertRoleEnabled(user.organisationId, role);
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
      await pool.query(`UPDATE users SET ${sets.join(', ')} WHERE id = ? AND organisation_id = ? AND role = ?`, [
        ...params,
        id,
        user.organisationId,
        role,
      ]);
      if (body.isActive === false || body.password) {
        await revokeUserSessions(id, body.password ? 'password_reset' : 'account_changed');
      }
      await logAudit({
        organisationId: user.organisationId,
        userId: user.id,
        action: 'update',
        entity: info.entity,
        entityId: id,
      });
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

module.exports = { createService, isRoleEnabled, assertRoleEnabled, ROLE_INFO };
