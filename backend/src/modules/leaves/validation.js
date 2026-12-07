const { z } = require('zod');
const { listQuery, isoDate, optionalString } = require('../../utils/schemas');

/** Longer absences need the office, not a leave request. */
const MAX_LEAVE_DAYS = 60;
const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000) + 1;

const createLeaveSchema = z
  .object({
    fromDate: isoDate,
    toDate: isoDate,
    reason: z.string().trim().min(5, 'Please give a reason (at least 5 characters)').max(500),
  })
  .refine((v) => v.toDate >= v.fromDate, { message: 'To date must be on or after the from date', path: ['toDate'] })
  .refine((v) => v.toDate < v.fromDate || daysBetween(v.fromDate, v.toDate) <= MAX_LEAVE_DAYS, {
    message: `A leave can last at most ${MAX_LEAVE_DAYS} days`,
    path: ['toDate'],
  });

const reviewLeaveSchema = z.object({
  status: z.enum(['approved', 'rejected']),
  note: optionalString(500),
});

const listLeavesSchema = listQuery.extend({
  status: z.preprocess(
    (v) => (v === '' || v === 'all' ? undefined : v),
    z.enum(['pending', 'approved', 'rejected']).optional(),
  ),
});

module.exports = { createLeaveSchema, reviewLeaveSchema, listLeavesSchema, MAX_LEAVE_DAYS };
