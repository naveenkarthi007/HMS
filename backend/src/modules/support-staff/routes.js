const express = require('express');
const asyncHandler = require('../../utils/asyncHandler');
const authenticate = require('../../middleware/authenticate');
const authorize = require('../../middleware/authorize');
const { validate } = require('../../middleware/validate');
const { idParam } = require('../../utils/schemas');
const { createService } = require('./service');
const { createController } = require('./controller');
const v = require('./validation');

/** CRUD router for one support-staff role; only the org admin (or super admin platform view) may use it. */
function createRouter(role, exportName) {
  const controller = createController(createService(role), exportName);
  const router = express.Router();
  router.use(authenticate, authorize('org_admin'));

  router.get('/export', validate({ query: v.listStaffSchema }), asyncHandler(controller.exportCsv));
  router.get('/', validate({ query: v.listStaffSchema }), asyncHandler(controller.list));
  router.post('/', validate({ body: v.createStaffSchema }), asyncHandler(controller.create));
  router.get('/:id', validate({ params: idParam }), asyncHandler(controller.getById));
  router.patch('/:id', validate({ params: idParam, body: v.updateStaffSchema }), asyncHandler(controller.update));
  router.delete('/:id', validate({ params: idParam }), asyncHandler(controller.remove));
  return router;
}

module.exports = {
  messManagerRoutes: createRouter('mess_manager', 'mess-managers'),
  caretakerRoutes: createRouter('caretaker', 'caretakers'),
};
