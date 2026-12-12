/**
 * Server-side sign-in sessions (table `user_sessions`) and their refresh tokens.
 */
const crypto = require('crypto');
const env = require('../../config/env');
const { pool } = require('../../config/db');
const { toggleSelect, isUserRoleEnabled } = require('../../utils/roles');
const { recheckSessions } = require('../../live/events');

/** Active sessions kept per user; older ones are signed out when a new sign-in happens. */
const MAX_SESSIONS_PER_USER = 10;

const toMysqlDate = (date) => date.toISOString().slice(0, 19).replace('T', ' ');

const SESSION_SELECT = `
     SELECT s.id AS sessionId, s.expires_at AS sessionExpiresAt, s.revoked_at AS revokedAt,
            s.view_organisation_id AS viewOrganisationId,
            u.id, u.name, u.role, u.gender, u.hostel_gender, u.organisation_id AS organisationId, u.is_active AS isActive,
            u.must_change_password AS mustChangePassword, o.is_active AS organisationActive,
            ${toggleSelect('o')}
       FROM user_sessions s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN organisations o ON o.id = u.organisation_id`;

/** `{ user }`, or `{ reason }` when the session behind this row cannot be used. */
function sessionUser(row) {
  if (!row) return { reason: 'SESSION_NOT_FOUND' };
  if (row.revokedAt) return { reason: 'SESSION_REVOKED' };
  if (new Date(row.sessionExpiresAt).getTime() <= Date.now()) return { reason: 'SESSION_EXPIRED' };
  if (!row.isActive) return { reason: 'ACCOUNT_DISABLED' };
  if (row.role !== 'super_admin' && !row.organisationActive) return { reason: 'ORGANISATION_DISABLED' };
  if (row.role !== 'super_admin' && !isUserRoleEnabled(row)) return { reason: 'ROLE_DISABLED' };
  return {
    user: {
      id: row.id,
      name: row.name,
      role: row.role,
      gender: row.gender,
      hostelGender: row.hostel_gender || null,
      organisationId: row.organisationId === null ? null : Number(row.organisationId),
      sessionId: row.sessionId,
      mustChangePassword: Boolean(row.mustChangePassword),
      viewOrganisationId: row.viewOrganisationId === null ? null : Number(row.viewOrganisationId),
    },
  };
}

/**
 * The user behind a session, read fresh from the database on every request.
 * Returns `{ user }` or `{ reason }` when the session cannot be used.
 */
async function loadSessionUser(sessionId, userId) {
  const [rows] = await pool.query(`${SESSION_SELECT} WHERE s.id = ? AND s.user_id = ? LIMIT 1`, [sessionId, userId]);
  return sessionUser(rows[0]);
}

/** The same check for many sessions at once: Map(sessionId → user), holding only the usable ones. */
async function loadSessionUsers(sessionIds) {
  const users = new Map();
  if (!sessionIds.length) return users;
  const [rows] = await pool.query(`${SESSION_SELECT} WHERE s.id IN (?)`, [sessionIds]);
  for (const row of rows) {
    const { user } = sessionUser(row);
    if (user) users.set(row.sessionId, user);
  }
  return users;
}

/** Creates a session row; signs out the oldest sessions beyond MAX_SESSIONS_PER_USER. */
async function createSession(conn, userId) {
  const id = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + env.SESSION_MAX_DAYS * 86400 * 1000);
  await conn.query('INSERT INTO user_sessions (id, user_id, expires_at) VALUES (?, ?, ?)', [
    id,
    userId,
    toMysqlDate(expiresAt),
  ]);
  // Read the ids first (a read takes no locks), then update only those rows by primary key. A single joined
  // UPDATE may scan the whole table while it is small and deadlock with other users signing in.
  const [old] = await conn.query(
    `SELECT id FROM user_sessions
      WHERE user_id = ? AND revoked_at IS NULL AND expires_at > CURRENT_TIMESTAMP
      ORDER BY created_at DESC, id DESC
      LIMIT 18446744073709551615 OFFSET ?`,
    [userId, MAX_SESSIONS_PER_USER],
  );
  for (const row of old) {
    await conn.query(
      `UPDATE user_sessions SET revoked_at = CURRENT_TIMESTAMP, revoke_reason = 'session_limit'
        WHERE id = ? AND revoked_at IS NULL`,
      [row.id],
    );
  }
  recheckSessions({ userId }, conn);
  return { id, expiresAt };
}

/** Signs out one session (all of its refresh tokens stop working with it). */
async function revokeSession(sessionId, reason, conn = pool) {
  if (!sessionId) return;
  await conn.query(
    'UPDATE user_sessions SET revoked_at = CURRENT_TIMESTAMP, revoke_reason = ? WHERE id = ? AND revoked_at IS NULL',
    [reason, sessionId],
  );
  await conn.query(
    'UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE session_id = ? AND revoked_at IS NULL',
    [sessionId],
  );
  recheckSessions({ sessionId }, conn);
}

/**
 * Signs out every session of a user (deactivation, password reset, token theft),
 * optionally keeping the session making the request.
 */
async function revokeUserSessions(userId, reason, { exceptSessionId = null, conn = pool } = {}) {
  const keep = exceptSessionId ? ' AND id <> ?' : '';
  const params = exceptSessionId ? [reason, userId, exceptSessionId] : [reason, userId];
  await conn.query(
    `UPDATE user_sessions SET revoked_at = CURRENT_TIMESTAMP, revoke_reason = ?
      WHERE user_id = ? AND revoked_at IS NULL${keep}`,
    params,
  );
  const tokenKeep = exceptSessionId ? ' AND session_id <> ?' : '';
  await conn.query(
    `UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = ? AND revoked_at IS NULL${tokenKeep}`,
    exceptSessionId ? [userId, exceptSessionId] : [userId],
  );
  recheckSessions({ userId }, conn);
}

async function setViewOrganisation(sessionId, organisationId) {
  await pool.query('UPDATE user_sessions SET view_organisation_id = ? WHERE id = ?', [organisationId, sessionId]);
}

/**
 * Housekeeping: removes refresh tokens past their expiry and sessions that ended more than a day ago.
 * Revoked-but-unexpired refresh tokens are kept so that reuse of a stolen token is still detected.
 */
async function cleanupExpired() {
  const [tokens] = await pool.query('DELETE FROM refresh_tokens WHERE expires_at < CURRENT_TIMESTAMP');
  const [sessions] = await pool.query(
    `DELETE FROM user_sessions
      WHERE expires_at < CURRENT_TIMESTAMP - INTERVAL 1 DAY
         OR (revoked_at IS NOT NULL AND revoked_at < CURRENT_TIMESTAMP - INTERVAL ? DAY)`,
    [env.REFRESH_TOKEN_TTL_DAYS + 1],
  );
  return { refreshTokens: tokens.affectedRows, sessions: sessions.affectedRows };
}

module.exports = {
  MAX_SESSIONS_PER_USER,
  toMysqlDate,
  loadSessionUser,
  loadSessionUsers,
  createSession,
  revokeSession,
  revokeUserSessions,
  setViewOrganisation,
  cleanupExpired,
};
