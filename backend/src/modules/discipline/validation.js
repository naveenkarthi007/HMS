const { z } = require('zod');
const { listQuery, id, isoDate, emptyToUndefined } = require('../../utils/schemas');
const { localToday, addDays } = require('../../utils/dates');

const CATEGORIES = [
  'late_return',
  'fighting',
  'property_damage',
  'ragging',
  'smoking_alcohol',
  'misbehaviour',
  'other',
];
const STATUSES = ['open', 'action_taken', 'closed'];
const ACTION_TYPES = ['warning', 'parent_call', 'counselling', 'fine', 'suspension', 'other'];

const note = (message) => z.string().trim().min(5, message).max(2000);

const createIssueSchema = z.object({
  registerNo: z.string().trim().min(1, 'Enter the roll number').max(30),
  category: z.enum(CATEGORIES),
  incidentDate: isoDate
    .refine((v) => v <= localToday(), 'The date cannot be in the future')
    .refine((v) => v >= addDays(localToday(), -365), 'The date cannot be more than a year ago'),
  description: z.string().trim().min(10, 'Please describe what happened (at least 10 characters)').max(2000),
});

const actionSchema = z.object({
  actionType: z.enum(ACTION_TYPES),
  note: note('Describe what was done (at least 5 characters)'),
});

const closeSchema = z.object({ note: note('Add a final note (at least 5 characters)') });
const reopenSchema = z.object({ note: note('Say why it is reopened (at least 5 characters)') });

const listIssuesSchema = listQuery.extend({
  status: emptyToUndefined(z.enum(STATUSES).optional()),
  category: emptyToUndefined(z.enum(CATEGORIES).optional()),
});

const studentSearchSchema = z.object({ search: z.string().trim().min(1).max(30) });

const attachmentParams = z.object({ id, attachmentId: id });

module.exports = {
  createIssueSchema,
  actionSchema,
  closeSchema,
  reopenSchema,
  listIssuesSchema,
  studentSearchSchema,
  attachmentParams,
};
