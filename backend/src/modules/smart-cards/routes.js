const express = require('express');
const { z } = require('zod');
const asyncHandler = require('../../utils/asyncHandler');
const authenticate = require('../../middleware/authenticate');
const authorize = require('../../middleware/authorize');
const { validate } = require('../../middleware/validate');
const { ADMIN_ROLES, STAFF_ROLES, SECURITY } = require('../../utils/roles');
const { idParam, listQuery, emptyToUndefined, optionalString } = require('../../utils/schemas');
const { sendList, sendData } = require('../../utils/pagination');
const service = require('./service');
const { uploadSmartCard } = require('./upload');

const router = express.Router();
router.use(authenticate);

const APPROVERS = ['org_admin', 'girls_hostel_manager', 'warden'];
const STAFF = [...ADMIN_ROLES, 'warden'];

const listSchema = listQuery.extend({
  status: emptyToUndefined(z.enum(['open', 'pending_warden', 'pending_manager', 'approved', 'rejected']).optional()),
});
const reviewSchema = z.object({ decision: z.enum(['approved', 'rejected']), note: optionalString(500) });

router.get(
  '/mine',
  authorize('student'),
  asyncHandler(async (req, res) => sendData(res, await service.mine(req.user))),
);

router.get(
  '/requests',
  authorize(...STAFF),
  validate({ query: listSchema }),
  asyncHandler(async (req, res) => {
    const { rows, total, pagination } = await service.listRequests(req.user, req.query);
    sendList(res, rows, pagination, total);
  }),
);
router.post(
  '/requests',
  authorize('student'),
  uploadSmartCard,
  asyncHandler(async (req, res) => sendData(res, await service.submit(req.user, req.card))),
);
router.get(
  '/requests/:id',
  authorize(...STAFF),
  validate({ params: idParam }),
  asyncHandler(async (req, res) => sendData(res, await service.getRequest(req.user, req.params.id))),
);
router.post(
  '/requests/:id/review',
  authorize(...APPROVERS),
  validate({ params: idParam, body: reviewSchema }),
  asyncHandler(async (req, res) => sendData(res, await service.review(req.user, req.params.id, req.body))),
);

router.get(
  '/students/:id',
  authorize(...STAFF_ROLES, SECURITY),
  validate({ params: idParam }),
  asyncHandler(async (req, res) => sendData(res, await service.cardOfStudent(req.user, req.params.id))),
);
router.get(
  '/photos/:id',
  authorize(...STAFF_ROLES, SECURITY, 'student'),
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    const photo = await service.photo(req.user, req.params.id);
    res.setHeader('Content-Type', photo.mimeType);
    res.setHeader('Content-Disposition', 'inline');
    res.send(photo.data);
  }),
);

module.exports = router;
