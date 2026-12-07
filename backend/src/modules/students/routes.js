const express = require('express');
const asyncHandler = require('../../utils/asyncHandler');
const authenticate = require('../../middleware/authenticate');
const authorize = require('../../middleware/authorize');
const { validate } = require('../../middleware/validate');
const { ADMIN_ROLES, STAFF_ROLES, CARETAKER } = require('../../utils/roles');
const { idParam } = require('../../utils/schemas');
const controller = require('./controller');
const v = require('./validation');

const router = express.Router();

router.use(authenticate);

// Declared before /:id. CSV of every row matching the same filters as the list.
router.get(
  '/export',
  authorize('super_admin', ...STAFF_ROLES, CARETAKER),
  validate({ query: v.listStudentsSchema }),
  asyncHandler(controller.exportCsv),
);

router.get('/departments', authorize('super_admin', ...STAFF_ROLES, CARETAKER), asyncHandler(controller.departments));

// Student self-service (declared before /:id)
router.get('/me', authorize('student'), asyncHandler(controller.me));
router.patch(
  '/me',
  authorize('student'),
  validate({ body: v.updateOwnProfileSchema }),
  asyncHandler(controller.updateMe),
);

router.post(
  '/import',
  authorize(...ADMIN_ROLES),
  validate({ body: v.importSchema }),
  asyncHandler(controller.importCsv),
);

router.get('/', authorize('super_admin', ...STAFF_ROLES, CARETAKER), validate({ query: v.listStudentsSchema }), asyncHandler(controller.list));
router.post('/', authorize(...ADMIN_ROLES), validate({ body: v.createStudentSchema }), asyncHandler(controller.create));
router.get('/:id', authorize('super_admin', ...STAFF_ROLES, CARETAKER), validate({ params: idParam }), asyncHandler(controller.getById));
router.patch(
  '/:id',
  authorize(...ADMIN_ROLES),
  validate({ params: idParam, body: v.updateStudentSchema }),
  asyncHandler(controller.update),
);
router.delete('/:id', authorize(...ADMIN_ROLES), validate({ params: idParam }), asyncHandler(controller.remove));

module.exports = router;
