const AppError = require('../utils/AppError');
const { verifyAccessToken } = require('../modules/auth/tokens');
const { loadSessionUser } = require('../modules/auth/sessions');

const ACCESS_COOKIE = 'access_token';

/**
 * Resolves the signed-in user from the httpOnly access-token cookie.
 * The token only proves *which* session this is; the session and the user (role, organisation,
 * active flag) are loaded from the database, so revoked sessions and deactivated accounts are
 * rejected immediately. Returns `{ user }` or `{ code }`.
 */
async function resolveUser(req) {
  const token = req.cookies?.[ACCESS_COOKIE];
  if (!token) return { code: 'UNAUTHORIZED' };
  let claims;
  try {
    claims = verifyAccessToken(token);
  } catch (err) {
    return { code: err.name === 'TokenExpiredError' ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN' };
  }
  const result = await loadSessionUser(claims.sessionId, claims.userId);
  if (!result.user) return { code: result.reason };
  return { user: result.user };
}

/** Auth endpoints that stay usable while a password change is pending. */
function createAuthenticate({ allowPendingPasswordChange = false } = {}) {
  return async function authenticate(req, res, next) {
    try {
      const { user, code } = await resolveUser(req);
      if (!user) return next(AppError.unauthorized(AppError.DENIED_MESSAGE, code));
      req.user = user;
      if (user.mustChangePassword && !allowPendingPasswordChange) {
        return next(
          new AppError(403, 'PASSWORD_CHANGE_REQUIRED', 'Set a new password to continue.', { mustChangePassword: true }),
        );
      }
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

const authenticate = createAuthenticate();
authenticate.allowPendingPasswordChange = createAuthenticate({ allowPendingPasswordChange: true });
authenticate.resolveUser = resolveUser;
authenticate.ACCESS_COOKIE = ACCESS_COOKIE;

module.exports = authenticate;
