const { z } = require('zod');
const { emptyToUndefined, listQuery, phone, gender, booleanish } = require('../../utils/schemas');
const { password } = require('../auth/validation');

const createStaffSchema = z.object({
  name: z.string().trim().min(2, 'Name is required').max(120),
  email: z.string().trim().toLowerCase().email('Enter a valid email').max(150),
  password,
  gender: emptyToUndefined(gender.nullable().optional()),
  phone,
});

const updateStaffSchema = z.object({
  name: z.string().trim().min(2, 'Name is required').max(120).optional(),
  gender: emptyToUndefined(gender.nullable().optional()),
  phone,
  isActive: booleanish.optional(),
  password: z.preprocess((v) => (v === '' ? undefined : v), password.optional()),
});

const listStaffSchema = listQuery.extend({
  status: emptyToUndefined(z.enum(['active', 'inactive']).optional()),
});

module.exports = { createStaffSchema, updateStaffSchema, listStaffSchema };
