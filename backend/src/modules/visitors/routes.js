const express = require('express');
const { z } = require('zod');
const asyncHandler = require('../../utils/asyncHandler');
const authenticate = require('../../middleware/authenticate');
const authorize = require('../../middleware/authorize');
const { validate } = require('../../middleware/validate');
const { STAFF_ROLES, SECURITY } = require('../../utils/roles');
const {
  idParam,
  listQuery,
  emptyToUndefined,
  optionalString,
  isoDateTime,
  id,
  phone,
  booleanish,
} = require('../../utils/schemas');
const { sendList, sendData } = require('../../utils/pagination');
const { sendExport, fmt } = require('../../utils/exporter');
const service = require('./service');

const MAX_VISIT_HOURS = 12;
const RELATIONS = ['father', 'mother', 'guardian', 'sibling', 'relative', 'friend', 'other'];
const ID_TYPES = ['aadhaar', 'driving_licence', 'voter_id', 'passport', 'college_id', 'other'];
const STATUSES = ['pending', 'approved', 'rejected', 'cancelled', 'inside', 'completed', 'expired', 'overdue'];

const createSchema = z
  .object({
    studentId: id.optional(),
    personId: id.optional(),
    visitorName: z.string().trim().min(2, 'Enter the visitor’s name').max(120).optional(),
    visitorPhone: phone,
    relation: z.enum(RELATIONS).optional(),
    purpose: z.string().trim().min(3, 'Give the purpose of the visit').max(500),
    expectedArrival: isoDateTime,
    expectedDeparture: isoDateTime,
  })
  .refine((v) => v.expectedDeparture > v.expectedArrival, {
    message: 'Leaving time must be after the arrival time',
    path: ['expectedDeparture'],
  })
  .refine(
    (v) => Date.parse(`${v.expectedDeparture}Z`) - Date.parse(`${v.expectedArrival}Z`) <= MAX_VISIT_HOURS * 3600 * 1000,
    { message: `A visit can last at most ${MAX_VISIT_HOURS} hours`, path: ['expectedDeparture'] },
  );

const listSchema = listQuery.extend({
  status: emptyToUndefined(z.enum(STATUSES).optional()),
  from: emptyToUndefined(isoDateTime.optional()),
  to: emptyToUndefined(isoDateTime.optional()),
  includeInside: emptyToUndefined(booleanish.optional()),
});

const reviewSchema = z.object({ decision: z.enum(['approved', 'rejected']), note: optionalString(500) });
const checkInSchema = z.object({
  faceVerified: booleanish.optional(),
  idType: z.enum(ID_TYPES).optional(),
  idLast4: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9]{4}$/, 'Enter the last 4 characters only')
    .optional(),
});
const searchSchema = z.object({ search: z.string().trim().min(2, 'Type at least 2 characters').max(100) });

const COLUMNS = [
  { header: 'student', value: (v) => v.studentName },
  { header: 'register_no', value: (v) => v.registerNo },
  { header: 'hostel', value: (v) => v.hostelName },
  { header: 'room_number', value: (v) => v.roomNumber },
  { header: 'visitor', value: (v) => v.visitorName },
  { header: 'relation', value: (v) => v.relation },
  { header: 'phone', value: (v) => v.visitorPhone },
  { header: 'purpose', value: (v) => v.purpose },
  { header: 'expected_arrival', value: (v) => fmt.dateTime(v.expectedArrival) },
  { header: 'status', value: (v) => v.status },
  { header: 'requested_by', value: (v) => (v.createdVia === 'security' ? 'Security' : 'Student') },
  { header: 'approved_by', value: (v) => v.reviewedByName },
  { header: 'time_in', value: (v) => fmt.dateTime(v.checkedInAt) },
  { header: 'checked_in_by', value: (v) => v.checkedInByName },
  { header: 'time_out', value: (v) => fmt.dateTime(v.checkedOutAt) },
  { header: 'checked_out_by', value: (v) => v.checkedOutByName },
];

const router = express.Router();
router.use(authenticate);

const READERS = [...STAFF_ROLES, SECURITY, 'student'];

// Declared before /:id.
router.get(
  '/export',
  authorize(...STAFF_ROLES, SECURITY),
  validate({ query: listSchema }),
  asyncHandler(async (req, res) => {
    const { rows } = await service.list(req.user, { ...req.query, exportAll: true });
    await sendExport(res, 'visitor-log', COLUMNS, rows);
  }),
);
router.get(
  '/students',
  authorize(SECURITY),
  validate({ query: searchSchema }),
  asyncHandler(async (req, res) => sendData(res, await service.searchStudents(req.user, req.query.search))),
);
router.get(
  '/',
  authorize(...READERS),
  validate({ query: listSchema }),
  asyncHandler(async (req, res) => {
    const { rows, total, pagination } = await service.list(req.user, req.query);
    sendList(res, rows, pagination, total);
  }),
);
router.post(
  '/',
  authorize('student', SECURITY),
  validate({ body: createSchema }),
  asyncHandler(async (req, res) => sendData(res, await service.create(req.user, req.body))),
);
router.post(
  '/:id/review',
  authorize(...STAFF_ROLES),
  validate({ params: idParam, body: reviewSchema }),
  asyncHandler(async (req, res) => sendData(res, await service.review(req.user, req.params.id, req.body))),
);
router.post(
  '/:id/cancel',
  authorize('student'),
  validate({ params: idParam }),
  asyncHandler(async (req, res) => sendData(res, await service.cancel(req.user, req.params.id))),
);
router.post(
  '/:id/check-in',
  authorize(SECURITY),
  validate({ params: idParam, body: checkInSchema }),
  asyncHandler(async (req, res) => sendData(res, await service.checkIn(req.user, req.params.id, req.body))),
);
router.post(
  '/:id/check-out',
  authorize(SECURITY),
  validate({ params: idParam }),
  asyncHandler(async (req, res) => sendData(res, await service.checkOut(req.user, req.params.id))),
);

module.exports = router;
