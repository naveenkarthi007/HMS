const { z } = require('zod');
const { emptyToUndefined, gender, id } = require('../../utils/schemas');

const summaryQuerySchema = z.object({
  gender: emptyToUndefined(gender.optional()),
  hostelId: emptyToUndefined(id.optional()),
});

/** Super admin: one organisation's complete report as Excel or PDF. */
const platformExportSchema = z.object({
  organisationId: id,
  format: z.enum(['xlsx', 'pdf'], { message: 'Choose Excel or PDF' }),
});

module.exports = { summaryQuerySchema, platformExportSchema };
