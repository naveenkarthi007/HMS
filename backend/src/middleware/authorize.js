const AppError = require('../utils/AppError');

/**
 * Role + organisation guard. Every role except super_admin must belong to an organisation.
 * Usage: authorize('org_admin', 'warden')
 *
 * Platform view: a super_admin may send `X-Organisation-Id` to work inside one organisation.
 * On organisation-scoped routes (those open to org_admin) the request is then handled exactly
 * like that organisation's admin — reading and changing data. The organisation id never comes
 * from the request body, and audit logs record the super admin as the actor.
 */
function authorize(...roles) {
  return (req, res, next) => {
    if (!req.user) return next(AppError.unauthorized());

    const user = req.user;
    if (user.role === 'super_admin') {
      const viewOrg = Number(req.get('x-organisation-id'));
      if (Number.isInteger(viewOrg) && viewOrg > 0) {
        req.user = { ...user, role: 'org_admin', organisationId: viewOrg, platformView: true, realRole: 'super_admin' };
      }
      return next();
    }

    if (roles.length && !roles.includes(user.role)) return next(AppError.forbidden());
    if (!user.organisationId) {
      return next(AppError.forbidden('Your account is not linked to an organisation'));
    }
    return next();
  };
}

module.exports = authorize;
