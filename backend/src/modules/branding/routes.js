const express = require('express');
const asyncHandler = require('../../utils/asyncHandler');
const authenticate = require('../../middleware/authenticate');
const { validate } = require('../../middleware/validate');
const { idParam } = require('../../utils/schemas');
const controller = require('./controller');

const router = express.Router();

// Readable while a first-login password change is pending, so that screen can show the logo too.
// Access (own organisation, or super admin) is checked in the service.
router.get(
  '/organisations/:id/logo',
  authenticate.allowPendingPasswordChange,
  validate({ params: idParam }),
  asyncHandler(controller.organisationLogo),
);

module.exports = router;
