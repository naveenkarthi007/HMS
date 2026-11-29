const { z } = require('zod');
const { emptyToUndefined, id, listQuery } = require('../../utils/schemas');

const listAuditLogsSchema = listQuery.extend({
  organisationId: emptyToUndefined(id.optional()),
  entity: emptyToUndefined(z.string().trim().max(60).optional()),
  action: emptyToUndefined(z.string().trim().max(60).optional()),
});

module.exports = { listAuditLogsSchema };
