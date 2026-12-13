const bcrypt = require('bcrypt');
const env = require('../../config/env');
const { passwordChecks } = require('../../config/threads');
const { FAILED_LOGINS_MESSAGE } = require('../../middleware/rateLimits');
const { pool, withTransaction } = require('../../config/db');
const AppError = require('../../utils/AppError');
const { safeDecrypt } = require('../../utils/fieldCrypto');
const { securityLog, maskEmail, alreadyLogged } = require('../../utils/securityLog');
const { logAudit } = require('../audit/service');
const { fetchAssignmentsMap, formatAssignmentSummary } = require('../wardens/service');
const { fetchCaretakerAssignments, formatCaretakerSummary } = require('../support-staff/service');
const {
  sha256,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  verifyAccessToken,
  readSessionId,
} = require('./tokens');
const sessions = require('./sessions');
const { logoVersion } = require('../organisations/logo');
const { toggleSelect, isUserRoleEnabled, enabledRoles, enabledRoleSides } = require('../../utils/roles');

/**
 * Compared against when the email does not exist, with the same cost as real hashes,
 * so a failed sign-in takes the same time whether or not the account exists.
 */
const DUMMY_HASH = bcrypt.hashSync(`dummy-${Date.now()}`, env.BCRYPT_ROUNDS);

/** A rotated refresh token presented again within this window is a race between tabs, not theft. */
const ROTATION_GRACE_MS = 60 * 1000;

const SESSION_EXPIRED = 'Session expired, please sign in again';

async function findUserForAuth(where, param, conn = pool) {
  const [rows] = await conn.query(
    `SELECT u.id, u.organisation_id, u.name, u.email, u.password_hash, u.must_change_password, u.role, u.gender,
            u.hostel_gender, u.phone, u.is_active, u.last_login_at, o.name AS organisation_name, o.code AS organisation_code,
            o.is_active AS organisation_active, o.logo_updated_at AS organisation_logo_updated_at,
            ${toggleSelect('o')},
            s.id AS student_id
       FROM users u
       LEFT JOIN organisations o ON o.id = u.organisation_id
       LEFT JOIN students s ON s.user_id = u.id
      WHERE ${where}
      LIMIT 1`,
    [param],
  );
  return rows[0] || null;
}

function publicUser(row, assignmentSummary = null) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    gender: row.gender,
    hostelGender: row.hostel_gender || null,
    phone: safeDecrypt(row.phone),
    studentId: row.student_id || null,
    assignmentSummary,
    lastLoginAt: row.last_login_at,
    mustChangePassword: Boolean(row.must_change_password),
    organisation: row.organisation_id
      ? {
          id: row.organisation_id,
          name: row.organisation_name,
          code: row.organisation_code,
          logoVersion: logoVersion(row.organisation_logo_updated_at),
          enabledRoles: enabledRoles(row),
          roleSides: enabledRoleSides(row),
        }
      : null,
  };
}

async function buildPublicUser(row) {
  if (row.role === 'caretaker') {
    const map = await fetchCaretakerAssignments([row.id]);
    return publicUser(row, formatCaretakerSummary(map.get(row.id) || []) || null);
  }
  if (row.role !== 'warden') return publicUser(row);
  const map = await fetchAssignmentsMap([row.id]);
  const summary = formatAssignmentSummary(map.get(row.id) || []);
  return publicUser(row, summary || null);
}

async function viewOrganisationOf(role, viewOrganisationId) {
  if (role !== 'super_admin' || !viewOrganisationId) return null;
  const [rows] = await pool.query(
    `SELECT id, name, code, logo_updated_at, ${toggleSelect('organisations')} FROM organisations WHERE id = ?`,
    [viewOrganisationId],
  );
  if (!rows[0]) return null;
  const { logo_updated_at: updatedAt, id, name, code } = rows[0];
  return {
    id,
    name,
    code,
    logoVersion: logoVersion(updatedAt),
    enabledRoles: enabledRoles(rows[0]),
    roleSides: enabledRoleSides(rows[0]),
  };
}

function assertCanSignIn(row) {
  if (!row.is_active) throw new AppError(403, 'ACCOUNT_DISABLED', 'Your account has been deactivated');
  if (row.role !== 'super_admin' && !row.organisation_active) {
    throw new AppError(403, 'ORGANISATION_DISABLED', 'Your organisation is currently inactive');
  }
  if (row.role !== 'super_admin' && row.organisation_id && !isUserRoleEnabled(row)) {
    throw new AppError(403, 'ROLE_DISABLED', 'This role is not enabled for your organisation');
  }
}

/** Stores a new refresh token for the session; it never outlives the session itself. */
async function issueRefreshToken(conn, row, session) {
  const sessionEnds = new Date(session.expiresAt).getTime();
  const expiresAtMs = Math.min(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 86400 * 1000, sessionEnds);
  const token = signRefreshToken(row.id, session.id, (expiresAtMs - Date.now()) / 1000);
  const expiresAt = new Date(expiresAtMs);
  await conn.query(
    `INSERT INTO refresh_tokens (organisation_id, user_id, session_id, token_hash, expires_at)
     VALUES (?, ?, ?, ?, ?)`,
    [row.organisation_id, row.id, session.id, sha256(token), sessions.toMysqlDate(expiresAt)],
  );
  return { token, expiresAt };
}

/** Sign-ins take turns for the password check, so a rush never occupies every worker thread. */
const waitingForTurn = [];
let checksRunning = 0;
async function oneOfFew(check) {
  if (checksRunning >= passwordChecks) await new Promise((resolve) => waitingForTurn.push(resolve));
  else checksRunning += 1;
  try {
    return await check();
  } finally {
    const next = waitingForTurn.shift();
    if (next) next();
    else checksRunning -= 1;
  }
}

async function login({ email, password }, req) {
  const row = await findUserForAuth('u.email = ?', email);
  const valid = await oneOfFew(() => {
    if (req.tooManyFailedLogins?.()) throw new AppError(429, 'RATE_LIMITED', FAILED_LOGINS_MESSAGE);
    return bcrypt.compare(password, row ? row.password_hash : DUMMY_HASH);
  });
  if (!row || !valid) {
    securityLog('login_failed', req, { email: maskEmail(email), reason: row ? 'bad_password' : 'unknown_email' });
    throw alreadyLogged(new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password'));
  }
  try {
    assertCanSignIn(row);
  } catch (err) {
    securityLog('login_blocked', req, { userId: row.id, reason: err.code });
    throw alreadyLogged(err);
  }

  // Upgrade hashes created with a lower bcrypt cost than the current setting.
  const rehash =
    bcrypt.getRounds(row.password_hash) < env.BCRYPT_ROUNDS ? await bcrypt.hash(password, env.BCRYPT_ROUNDS) : null;

  const { session, refresh } = await withTransaction(async (conn) => {
    await conn.query('UPDATE users SET last_login_at = CURRENT_TIMESTAMP WHERE id = ?', [row.id]);
    if (rehash) await conn.query('UPDATE users SET password_hash = ? WHERE id = ?', [rehash, row.id]);
    const created = await sessions.createSession(conn, row.id);
    return { session: created, refresh: await issueRefreshToken(conn, row, created) };
  });

  await logAudit({
    organisationId: row.organisation_id,
    userId: row.id,
    action: 'login',
    entity: 'users',
    entityId: row.id,
    meta: { ip: req.ip },
  });

  return {
    user: await buildPublicUser(row),
    access: signAccessToken(row.id, session.id),
    refresh,
    viewOrganisation: null,
  };
}

/**
 * Rotates the refresh token. Reusing a token that was replaced earlier means it was copied:
 * every session of that user is signed out.
 */
async function refresh(rawToken, req) {
  if (!rawToken) throw AppError.unauthorized(SESSION_EXPIRED, 'NO_REFRESH_TOKEN');
  try {
    verifyRefreshToken(rawToken);
  } catch {
    throw AppError.unauthorized(SESSION_EXPIRED, 'INVALID_REFRESH_TOKEN');
  }

  const outcome = await withTransaction(async (conn) => {
    const [rows] = await conn.query(
      `SELECT rt.id, rt.user_id, rt.session_id, rt.expires_at, rt.revoked_at,
              us.revoked_at AS session_revoked_at, us.expires_at AS session_expires_at,
              us.view_organisation_id
         FROM refresh_tokens rt
         JOIN user_sessions us ON us.id = rt.session_id
        WHERE rt.token_hash = ?
        FOR UPDATE`,
      [sha256(rawToken)],
    );
    const stored = rows[0];
    if (!stored) return { error: AppError.unauthorized(SESSION_EXPIRED, 'INVALID_REFRESH_TOKEN') };
    if (stored.session_revoked_at) return { error: AppError.unauthorized(SESSION_EXPIRED, 'SESSION_REVOKED') };

    if (stored.revoked_at) {
      const age = Date.now() - new Date(stored.revoked_at).getTime();
      if (age <= ROTATION_GRACE_MS) {
        // Another tab rotated this token a moment ago; its new cookies are already in the browser.
        return { error: AppError.unauthorized(SESSION_EXPIRED, 'REFRESH_TOKEN_ROTATED') };
      }
      await sessions.revokeUserSessions(stored.user_id, 'token_reuse', { conn });
      return {
        error: AppError.unauthorized(SESSION_EXPIRED, 'REFRESH_TOKEN_REUSED'),
        reuse: { userId: stored.user_id },
      };
    }
    const now = Date.now();
    if (new Date(stored.expires_at).getTime() <= now || new Date(stored.session_expires_at).getTime() <= now) {
      return { error: AppError.unauthorized(SESSION_EXPIRED, 'REFRESH_TOKEN_EXPIRED') };
    }

    const user = await findUserForAuth('u.id = ?', stored.user_id, conn);
    if (!user) return { error: AppError.unauthorized(SESSION_EXPIRED, 'INVALID_REFRESH_TOKEN') };
    assertCanSignIn(user);

    await conn.query('UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE id = ?', [stored.id]);
    await conn.query('UPDATE user_sessions SET last_refreshed_at = CURRENT_TIMESTAMP WHERE id = ?', [
      stored.session_id,
    ]);
    const session = { id: stored.session_id, expiresAt: stored.session_expires_at };
    const next = await issueRefreshToken(conn, user, session);
    return { user, session, refresh: next, viewOrganisationId: stored.view_organisation_id };
  });

  if (outcome.reuse) {
    securityLog('refresh_token_reuse', req, { userId: outcome.reuse.userId, action: 'all_sessions_revoked' });
    alreadyLogged(outcome.error);
  }
  if (outcome.error) throw outcome.error;

  return {
    user: await buildPublicUser(outcome.user),
    access: signAccessToken(outcome.user.id, outcome.session.id),
    refresh: outcome.refresh,
    viewOrganisation: await viewOrganisationOf(outcome.user.role, outcome.viewOrganisationId),
  };
}

/** Finds the session behind the cookies (signature checked, expiry ignored) and signs it out. */
async function logout({ refreshToken, accessToken }) {
  const sessionId = readSessionId(refreshToken, 'refresh') || readSessionId(accessToken, 'access');
  if (sessionId) await sessions.revokeSession(sessionId, 'logout');
  return Boolean(sessionId);
}

/** For the app's first load: who is signed in, without failing when nobody is. */
async function currentSession(user, accessToken) {
  const row = await findUserForAuth('u.id = ?', user.id);
  if (!row) return null;
  let accessTokenExpiresAt = null;
  try {
    accessTokenExpiresAt = verifyAccessToken(accessToken).expiresAt;
  } catch {
    accessTokenExpiresAt = null;
  }
  return {
    user: await buildPublicUser(row),
    accessTokenExpiresAt,
    viewOrganisation: await viewOrganisationOf(row.role, user.viewOrganisationId),
  };
}

async function me(user) {
  const row = await findUserForAuth('u.id = ?', user.id);
  if (!row) throw AppError.unauthorized();
  assertCanSignIn(row);
  return {
    ...(await buildPublicUser(row)),
    viewOrganisation: await viewOrganisationOf(row.role, user.viewOrganisationId),
  };
}

/**
 * Changes the signed-in user's password. Students may only do this when an admin-set password
 * must be replaced (first sign-in); otherwise their passwords are managed by the hostel office.
 * Every other session of the user is signed out and this session gets fresh tokens.
 */
async function changePassword(user, { currentPassword, newPassword }, req) {
  if (user.role === 'student' && !user.mustChangePassword) throw AppError.forbidden();
  const row = await findUserForAuth('u.id = ?', user.id);
  if (!row) throw AppError.unauthorized();
  const ok = await bcrypt.compare(currentPassword, row.password_hash);
  if (!ok) {
    securityLog('password_change_failed', req, { reason: 'bad_current_password' });
    throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', {
      currentPassword: 'Current password is incorrect',
    });
  }
  const hash = await bcrypt.hash(newPassword, env.BCRYPT_ROUNDS);

  const refreshed = await withTransaction(async (conn) => {
    await conn.query(
      `UPDATE users SET password_hash = ?, must_change_password = 0, password_changed_at = CURRENT_TIMESTAMP
        WHERE id = ?`,
      [hash, user.id],
    );
    await sessions.revokeUserSessions(user.id, 'password_changed', { exceptSessionId: user.sessionId, conn });
    await conn.query(
      'UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE session_id = ? AND revoked_at IS NULL',
      [user.sessionId],
    );
    const [[session]] = await conn.query('SELECT id, expires_at AS expiresAt FROM user_sessions WHERE id = ?', [
      user.sessionId,
    ]);
    return issueRefreshToken(conn, row, session);
  });

  await logAudit({
    organisationId: user.organisationId,
    userId: user.id,
    action: row.must_change_password ? 'set_initial_password' : 'change_password',
    entity: 'users',
    entityId: user.id,
  });

  const updated = await findUserForAuth('u.id = ?', user.id);
  return {
    user: await buildPublicUser(updated),
    access: signAccessToken(user.id, user.sessionId),
    refresh: refreshed,
  };
}

/** Super admin: remember which organisation is open in platform view (restored after a reload). */
async function setViewOrganisation(user, organisationId) {
  if (organisationId !== null) {
    const [rows] = await pool.query('SELECT id FROM organisations WHERE id = ?', [organisationId]);
    if (!rows[0]) throw new AppError(404, 'ORGANISATION_NOT_FOUND', 'Organisation not found');
  }
  await sessions.setViewOrganisation(user.sessionId, organisationId);
  return { viewOrganisation: await viewOrganisationOf('super_admin', organisationId) };
}

module.exports = { login, refresh, logout, currentSession, me, changePassword, setViewOrganisation };
