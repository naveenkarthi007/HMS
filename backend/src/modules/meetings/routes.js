const express = require('express');
const asyncHandler = require('../../utils/asyncHandler');
const authenticate = require('../../middleware/authenticate');
const authorize = require('../../middleware/authorize');
const { validate } = require('../../middleware/validate');
const { STAFF_ROLES, SUPPORT_ROLES } = require('../../utils/roles');
const { idParam } = require('../../utils/schemas');
const controller = require('./controller');
const v = require('./validation');
const { uploadMeetingPhotos } = require('./photos');

const router = express.Router();

router.use(authenticate);

/** Everyone in an organisation sees their meetings; org admins, hostel managers and wardens schedule them. */
const READERS = [...STAFF_ROLES, ...SUPPORT_ROLES, 'student'];
const ORGANISERS = STAFF_ROLES;

// Declared before /:id.
router.get(
  '/export',
  authorize(...STAFF_ROLES, ...SUPPORT_ROLES),
  validate({ query: v.listMeetingsSchema }),
  asyncHandler(controller.exportCsv),
);
router.get('/options', authorize(...READERS), asyncHandler(controller.options));
router.get(
  '/invitees',
  authorize(...ORGANISERS),
  validate({ query: v.inviteesQuerySchema }),
  asyncHandler(controller.invitees),
);

// Code timings: org admins (and the super admin in platform view).
router.get('/settings', authorize(...READERS), asyncHandler(controller.getSettings));
router.put(
  '/settings',
  authorize('org_admin'),
  validate({ body: v.settingsSchema }),
  asyncHandler(controller.updateSettings),
);

router.get('/', authorize(...READERS), validate({ query: v.listMeetingsSchema }), asyncHandler(controller.list));
router.post('/', authorize(...ORGANISERS), validate({ body: v.meetingSchema }), asyncHandler(controller.create));
router.get('/:id', authorize(...READERS), validate({ params: idParam }), asyncHandler(controller.getById));
router.patch(
  '/:id',
  authorize(...ORGANISERS),
  validate({ params: idParam, body: v.meetingSchema }),
  asyncHandler(controller.update),
);
router.post('/:id/cancel', authorize(...ORGANISERS), validate({ params: idParam }), asyncHandler(controller.cancel));

// OTPs (organiser), attendance by OTP (invitees), photos, review.
router.get('/:id/codes', authorize(...ORGANISERS), validate({ params: idParam }), asyncHandler(controller.codes));
router.post(
  '/:id/attend',
  authorize(...READERS),
  validate({ params: idParam, body: v.attendSchema }),
  asyncHandler(controller.attend),
);
router.post('/:id/end', authorize(...ORGANISERS), validate({ params: idParam }), asyncHandler(controller.endMeeting));
router.post(
  '/:id/extend',
  authorize(...ORGANISERS),
  validate({ params: idParam, body: v.extendSchema }),
  asyncHandler(controller.extend),
);
router.get(
  '/:id/attendance',
  authorize(...ORGANISERS),
  validate({ params: idParam }),
  asyncHandler(controller.attendanceList),
);
router.post(
  '/:id/photos',
  authorize(...ORGANISERS),
  validate({ params: idParam }),
  uploadMeetingPhotos,
  asyncHandler(controller.uploadPhotos),
);
router.get('/:id/photos', authorize(...ORGANISERS), validate({ params: idParam }), asyncHandler(controller.listPhotos));
router.get(
  '/:id/photos/:photoId',
  authorize(...ORGANISERS),
  validate({ params: v.photoParams }),
  asyncHandler(controller.getPhoto),
);
router.post(
  '/:id/review',
  authorize('org_admin', 'boys_hostel_manager', 'girls_hostel_manager'),
  validate({ params: idParam, body: v.reviewSchema }),
  asyncHandler(controller.review),
);

module.exports = router;
