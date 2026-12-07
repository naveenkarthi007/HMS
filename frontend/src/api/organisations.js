import api, { cleanParams, unwrap, unwrapData } from './client';

export const organisationsApi = {
  list: (params) => unwrap(api.get('/organisations', { params: cleanParams(params) })),
  get: (id) => unwrapData(api.get(`/organisations/${id}`)),
  create: (body) => unwrapData(api.post('/organisations', body)),
  update: (id, body) => unwrapData(api.patch(`/organisations/${id}`, body)),
  remove: (id) => unwrapData(api.delete(`/organisations/${id}`)),
  /** `image` is a data URL (PNG, JPEG or WebP, up to 300 KB). */
  setLogo: (id, image) => unwrapData(api.put(`/organisations/${id}/logo`, { image })),
  removeLogo: (id) => unwrapData(api.delete(`/organisations/${id}/logo`)),
  listAdmins: (id) => unwrapData(api.get(`/organisations/${id}/admins`)),
  createAdmin: (id, body) => unwrapData(api.post(`/organisations/${id}/admins`, body)),
  updateAdmin: (id, adminId, body) => unwrapData(api.patch(`/organisations/${id}/admins/${adminId}`, body)),
};
