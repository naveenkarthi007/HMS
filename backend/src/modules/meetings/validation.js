const { z } = require('zod');
const { listQuery, id, gender, isoDateTime, optionalString, emptyToUndefined } = require('../../utils/schemas');

/** Staff roles a meeting can invite as a group. */
const STAFF_AUDIENCE_ROLES = ['boys_hostel_manager', 'girls_hostel_manager', 'warden', 'mess_manager', 'caretaker'];
const MAX_HOURS = 24;

const audienceEntry = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('role'),
    role: z.enum(STAFF_AUDIENCE_ROLES),
    gender: z.preprocess((v) => (v === '' || v === 'all' ? null : v), gender.nullable().default(null)),
  }),
  z.object({ type: z.literal('hostel'), hostelId: id }),
  z.object({ type: z.literal('floor'), hostelId: id, floor: z.coerce.number().int().min(-2).max(100) }),
  z.object({ type: z.literal('year'), hostelId: id, year: z.coerce.number().int().min(1).max(5) }),
  z.object({ type: z.literal('user'), userId: id }),
]);

/** A 6-digit meeting OTP. */
const otp = (label) =>
  z
    .string({ required_error: `Enter the ${label}` })
    .trim()
    .regex(/^\d{6}$/, `The ${label} must be 6 digits`);

const meetingSchema = z
  .object({
    title: z.string().trim().min(3, 'Title must be at least 3 characters').max(150),
    agenda: optionalString(5000),
    location: optionalString(150),
    startsAt: isoDateTime,
    endsAt: isoDateTime,
    audience: z.array(audienceEntry).min(1, 'Choose who is invited').max(200, 'Up to 200 groups or people'),
    startCode: otp('Start OTP'),
    endCode: otp('End OTP'),
  })
  .superRefine((v, ctx) => {
    if (v.startCode === v.endCode) {
      ctx.addIssue({ code: 'custom', path: ['endCode'], message: 'Use a different code from the Start OTP' });
    }
    const start = Date.parse(`${v.startsAt.replace(' ', 'T')}Z`);
    const end = Date.parse(`${v.endsAt.replace(' ', 'T')}Z`);
    if (end <= start) ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'End time must be after the start' });
    else if (end - start > MAX_HOURS * 3600 * 1000) {
      ctx.addIssue({ code: 'custom', path: ['endsAt'], message: `A meeting can last up to ${MAX_HOURS} hours` });
    }
  });

const listMeetingsSchema = listQuery.extend({
  when: emptyToUndefined(z.enum(['upcoming', 'past', 'review']).optional()),
});

const inviteesQuerySchema = z.object({
  search: emptyToUndefined(z.string().trim().max(100).optional()),
  limit: emptyToUndefined(z.coerce.number().int().min(1).max(50).default(20)),
});

const attendSchema = z.object({
  purpose: z.enum(['start', 'end']),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter the 6-digit code'),
});

const extendSchema = z.object({ endsAt: isoDateTime });

const reviewSchema = z
  .object({
    decision: z.enum(['approve', 'reject']),
    reason: optionalString(500),
  })
  .superRefine((v, ctx) => {
    if (v.decision === 'reject' && (!v.reason || v.reason.length < 3)) {
      ctx.addIssue({ code: 'custom', path: ['reason'], message: 'Give a reason for rejecting' });
    }
  });

const minutes = (min, max) => z.coerce.number().int().min(min).max(max);
const settingsSchema = z.object({
  startCodeMinutes: minutes(1, 60),
  endBeforeMinutes: minutes(0, 60),
  endAfterMinutes: minutes(1, 120),
});

const photoParams = z.object({ id, photoId: id });

module.exports = {
  meetingSchema,
  listMeetingsSchema,
  inviteesQuerySchema,
  attendSchema,
  extendSchema,
  reviewSchema,
  settingsSchema,
  photoParams,
  STAFF_AUDIENCE_ROLES,
};
