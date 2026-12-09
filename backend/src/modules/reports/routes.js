const express = require('express');
const asyncHandler = require('../../utils/asyncHandler');
const authenticate = require('../../middleware/authenticate');
const authorize = require('../../middleware/authorize');
const { validate } = require('../../middleware/validate');
const { idParam } = require('../../utils/schemas');
const { MANAGER_ROLES } = require('../../utils/roles');
const controller = require('./controller');
const v = require('./validation');

const router = express.Router();

// Reports: org admin (super admin inside an organisation arrives as org_admin) and the hostel managers.
router.use(authenticate, authorize('org_admin', ...MANAGER_ROLES));

router.get('/people', validate({ query: v.listPeopleSchema }), asyncHandler(controller.listPeople));
router.get('/people/:id', validate({ params: idParam }), asyncHandler(controller.getReport));
router.get(
  '/people/:id/export',
  validate({ params: idParam, query: v.exportSchema }),
  asyncHandler(controller.exportReport),
);

module.exports = router;
