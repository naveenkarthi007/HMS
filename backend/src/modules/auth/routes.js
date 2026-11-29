const express = require('express');
const asyncHandler = require('../../utils/asyncHandler');
const authenticate = require('../../middleware/authenticate');
const authorize = require('../../middleware/authorize');
const { validate } = require('../../middleware/validate');
const { loginIpLimiter, loginAccountLimiter, refreshLimiter, passwordLimiter } = require('../../middleware/rateLimits');
const controller = require('./controller');
const { loginSchema, changePasswordSchema, viewOrganisationSchema } = require('./validation');

const router = express.Router();

router.post(
  '/login',
  loginIpLimiter,
  validate({ body: loginSchema }),
  loginAccountLimiter,
  asyncHandler(controller.login),
);
router.post('/refresh', refreshLimiter, asyncHandler(controller.refresh));
router.post('/logout', asyncHandler(controller.logout));
router.get('/session', asyncHandler(controller.session));

// Usable while a first-login password change is pending.
router.get('/me', authenticate.allowPendingPasswordChange, asyncHandler(controller.me));
router.patch(
  '/password',
  authenticate.allowPendingPasswordChange,
  passwordLimiter,
  validate({ body: changePasswordSchema }),
  asyncHandler(controller.changePassword),
);

router.put(
  '/view-organisation',
  authenticate,
  authorize('super_admin'),
  validate({ body: viewOrganisationSchema }),
  asyncHandler(controller.setViewOrganisation),
);

module.exports = router;
