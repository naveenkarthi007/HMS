import api, { cleanParams, unwrap, unwrapData } from './client';

export const reportsApi = {
  /** People the signed-in user may report on. */
  people: (params) => unwrap(api.get('/reports/people', { params: cleanParams(params) })),
  /** One person's full report: `{ person, sections: [{ key, title, summary, columns, rows }] }`. */
  report: (id) => unwrapData(api.get(`/reports/people/${id}`)),
};
