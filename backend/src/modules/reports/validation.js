const { z } = require('zod');
const { emptyToUndefined } = require('../../utils/schemas');

const ROLES = ['student', 'warden', 'caretaker', 'mess_manager', 'boys_hostel_manager', 'girls_hostel_manager'];

const listPeopleSchema = z.object({
  page: emptyToUndefined(z.coerce.number().int().min(1).default(1)),
  limit: emptyToUndefined(z.coerce.number().int().min(1).max(100).default(10)),
  search: emptyToUndefined(z.string().trim().max(100).optional()),
  role: emptyToUndefined(z.enum(ROLES).optional()),
  gender: emptyToUndefined(z.enum(['male', 'female']).optional()),
});

/** `?sections=profile,leaves` (none = every section); `format` is read by the exporter. */
const exportSchema = z.object({
  sections: emptyToUndefined(
    z
      .string()
      .regex(/^[a-z_]+(,[a-z_]+)*$/, 'Choose the sections to export')
      .optional(),
  ),
});

module.exports = { listPeopleSchema, exportSchema };
