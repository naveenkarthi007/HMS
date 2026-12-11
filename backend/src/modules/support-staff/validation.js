const { z } = require('zod');
const { emptyToUndefined, listQuery, phone, gender, booleanish, id } = require('../../utils/schemas');
const { password } = require('../auth/validation');

/** Boys' (male) or girls' (female) hostels: the side a mess manager or caretaker works on. */
const hostelGender = z.enum(['male', 'female'], { message: 'Choose boys’ or girls’ hostels' });

/** Same characters as a room number (letters, digits and dashes). */
const roomText = z
  .string()
  .trim()
  .max(20)
  .regex(/^[A-Za-z0-9-]*$/, 'Room numbers may contain letters, digits and dashes only');

/** A caretaker assignment: a whole hostel, one floor of it, a range of rooms, or one room. */
const assignmentItem = z
  .object({
    hostelId: id,
    scopeType: z.enum(['hostel', 'floor', 'room_range', 'room']).default('hostel'),
    floor: z.coerce
      .number()
      .int()
      .min(-2, 'Floors go from -2 to 100')
      .max(100, 'Floors go from -2 to 100')
      .nullable()
      .optional(),
    roomStart: roomText.nullable().optional(),
    roomEnd: roomText.nullable().optional(),
    roomNumber: roomText.nullable().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.scopeType === 'floor' && (val.floor === null || val.floor === undefined)) {
      ctx.addIssue({ code: 'custom', message: 'Floor number is required', path: ['floor'] });
    }
    if (val.scopeType === 'room' && !val.roomNumber) {
      ctx.addIssue({ code: 'custom', message: 'Room number is required', path: ['roomNumber'] });
    }
    if (val.scopeType === 'room_range' && (!val.roomStart || !val.roomEnd)) {
      ctx.addIssue({ code: 'custom', message: 'Start and end room numbers are required', path: ['roomStart'] });
    }
  });

const assignments = z.array(assignmentItem).max(200).optional();

const createStaffSchema = z.object({
  name: z.string().trim().min(2, 'Name is required').max(120),
  email: z.string().trim().toLowerCase().email('Enter a valid email').max(150),
  password,
  gender: emptyToUndefined(gender.nullable().optional()),
  hostelGender,
  phone,
  assignments,
});

const updateStaffSchema = z.object({
  name: z.string().trim().min(2, 'Name is required').max(120).optional(),
  gender: emptyToUndefined(gender.nullable().optional()),
  hostelGender: emptyToUndefined(hostelGender.optional()),
  phone,
  isActive: booleanish.optional(),
  password: z.preprocess((v) => (v === '' ? undefined : v), password.optional()),
  assignments,
});

const listStaffSchema = listQuery.extend({
  status: emptyToUndefined(z.enum(['active', 'inactive']).optional()),
  hostelGender: emptyToUndefined(hostelGender.optional()),
});

/** Security is one common role: no hostel side, no assignments. */
const SIDELESS = { hostelGender: true, assignments: true };
const createSecuritySchema = createStaffSchema.omit(SIDELESS);
const updateSecuritySchema = updateStaffSchema.omit(SIDELESS);

module.exports = {
  createStaffSchema,
  updateStaffSchema,
  listStaffSchema,
  createSecuritySchema,
  updateSecuritySchema,
};
