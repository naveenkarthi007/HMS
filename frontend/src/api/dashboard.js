import api, { cleanParams, unwrapData } from './client';

export const dashboardApi = {
  summary: (params) => unwrapData(api.get('/dashboard/summary', { params: cleanParams(params) })),
  /** Mess manager / caretaker dashboard. */
  support: () => unwrapData(api.get('/dashboard/support')),
  platform: () => unwrapData(api.get('/dashboard/platform')),
};
