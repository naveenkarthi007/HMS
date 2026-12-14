const express = require('express');
const asyncHandler = require('../../utils/asyncHandler');
const authenticate = require('../../middleware/authenticate');
const authorize = require('../../middleware/authorize');
const { validate } = require('../../middleware/validate');
const { ADMIN_ROLES, STAFF_ROLES, CARETAKER } = require('../../utils/roles');
const { idParam } = require('../../utils/schemas');
// Same rules for photos as complaints: up to 5 files, checked by their content.
const { uploadComplaintAttachments } = require('../complaints/attachments');
const controller = require('./controller');
const v = require('./validation');

const router = express.Router();

router.use(authenticate);

/**
 * Caretakers, wardens, hostel managers and org admins (and a super admin inside an organisation) see issues of the
 * students they look after and report issues about any student. Students never reach these routes.
 */
const REPORTERS = [...STAFF_ROLES, CARETAKER];

// Declared before /:id.
router.get(
  '/export',
  authorize(...REPORTERS),
  validate({ query: v.listIssuesSchema }),
  asyncHandler(controller.exportFile),
);
router.get('/summary', authorize(...REPORTERS), asyncHandler(controller.summary));
router.get(
  '/students',
  authorize(...REPORTERS),
  validate({ query: v.studentSearchSchema }),
  asyncHandler(controller.students),
);

router.get('/', authorize(...REPORTERS), validate({ query: v.listIssuesSchema }), asyncHandler(controller.list));
router.post(
  '/',
  authorize(...REPORTERS),
  uploadComplaintAttachments,
  validate({ body: v.createIssueSchema }),
  asyncHandler(controller.create),
);
router.get('/:id', authorize(...REPORTERS), validate({ params: idParam }), asyncHandler(controller.getById));
router.get(
  '/:id/attachments/:attachmentId',
  authorize(...REPORTERS),
  validate({ params: v.attachmentParams }),
  asyncHandler(controller.getAttachment),
);

router.post(
  '/:id/actions',
  authorize(...STAFF_ROLES),
  validate({ params: idParam, body: v.actionSchema }),
  asyncHandler(controller.recordAction),
);
router.post(
  '/:id/close',
  authorize(...ADMIN_ROLES),
  validate({ params: idParam, body: v.closeSchema }),
  asyncHandler(controller.close),
);
router.post(
  '/:id/reopen',
  authorize(...ADMIN_ROLES),
  validate({ params: idParam, body: v.reopenSchema }),
  asyncHandler(controller.reopen),
);

module.exports = router;
