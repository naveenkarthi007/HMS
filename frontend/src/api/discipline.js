import api, { cleanParams, unwrap, unwrapData } from './client';

export const disciplineApi = {
  list: (params) => unwrap(api.get('/discipline', { params: cleanParams(params) })),
  summary: () => unwrapData(api.get('/discipline/summary')),
  students: (search) => unwrapData(api.get('/discipline/students', { params: { search } })),
  get: (id) => unwrapData(api.get(`/discipline/${id}`)),
  create: (formData, { onUploadProgress } = {}) =>
    unwrapData(
      api.post('/discipline', formData, {
        headers: { 'Content-Type': undefined },
        timeout: 120000,
        onUploadProgress,
      }),
    ),
  /** `step`: actions | close | reopen */
  step: (id, step, body) => unwrapData(api.post(`/discipline/${id}/${step}`, body)),
};
