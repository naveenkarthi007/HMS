const express = require('express');
const asyncHandler = require('../../utils/asyncHandler');
const authenticate = require('../../middleware/authenticate');
const authorize = require('../../middleware/authorize');
const { validate } = require('../../middleware/validate');
const controller = require('./controller');
const { listAuditLogsSchema } = require('./validation');

const router = express.Router();

// Edit/audit logs are strictly visible to Platform Administration (super_admin) only.
router.use(authenticate, authorize('super_admin'));

router.get('/', validate({ query: listAuditLogsSchema }), asyncHandler(controller.list));

module.exports = router;
