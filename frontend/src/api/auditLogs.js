import api, { cleanParams, unwrap } from './client';

export const auditLogsApi = {
  list: (params) => unwrap(api.get('/audit-logs', { params: cleanParams(params) })),
};
