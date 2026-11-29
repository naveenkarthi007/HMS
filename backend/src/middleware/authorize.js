const { pool } = require('../config/db');
const AppError = require('../utils/AppError');

/**
 * Role + organisation guard. Every role except super_admin must belong to an organisation.
 * Usage: authorize('org_admin', 'warden')
 *
 * super_admin:
 *  - On routes open to org_admin, the super admin works inside one organisation by sending
 *    `X-Organisation-Id` (platform view). The organisation must exist; the request is then handled
 *    exactly like that organisation's admin and audit logs still record the super admin as the actor.
 *    Without the header such routes are refused, so nothing is ever read or written with a missing
 *    organisation id.
 *  - Routes that list super_admin itself (platform pages) work across all organisations.
 *  - Student-only and warden-only routes are refused: they act on "my own" records, which a super
 *    admin does not have.
 */
function authorize(...roles) {
  const allowsSuperAdmin = roles.length === 0 || roles.includes('super_admin');
  const organisationScoped = roles.includes('org_admin');

  return async (req, res, next) => {
    try {
      const user = req.user;
      if (!user) return next(AppError.unauthorized());

      if (user.role === 'super_admin') {
        const header = req.get('x-organisation-id');
        if (organisationScoped && header !== undefined && header !== '') {
          const organisationId = Number(header);
          if (!Number.isSafeInteger(organisationId) || organisationId <= 0) {
            return next(new AppError(400, 'INVALID_ORGANISATION', 'The selected organisation is not valid'));
          }
          const [rows] = await pool.query('SELECT id FROM organisations WHERE id = ?', [organisationId]);
          if (!rows[0]) return next(new AppError(404, 'ORGANISATION_NOT_FOUND', 'Organisation not found'));
          req.user = { ...user, role: 'org_admin', organisationId, platformView: true, realRole: 'super_admin' };
          return next();
        }
        if (allowsSuperAdmin) return next();
        if (organisationScoped) {
          return next(
            new AppError(400, 'ORGANISATION_REQUIRED', 'Open an organisation from Platform administration first'),
          );
        }
        return next(AppError.forbidden());
      }

      if (roles.length && !roles.includes(user.role)) return next(AppError.forbidden());
      if (!user.organisationId) return next(AppError.forbidden());
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

module.exports = authorize;
