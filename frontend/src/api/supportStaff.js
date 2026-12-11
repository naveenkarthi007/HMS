import api, { cleanParams, unwrap, unwrapData } from './client';

/** CRUD client for an optional staff role managed by the org admin (`/mess-managers`, `/caretakers`). */
const staffApi = (path) => ({
  list: (params) => unwrap(api.get(path, { params: cleanParams(params) })),
  get: (id) => unwrapData(api.get(`${path}/${id}`)),
  create: (body) => unwrapData(api.post(path, body)),
  update: (id, body) => unwrapData(api.patch(`${path}/${id}`, body)),
  remove: (id) => unwrapData(api.delete(`${path}/${id}`)),
});

export const supportStaffApi = {
  mess_manager: staffApi('/mess-managers'),
  caretaker: staffApi('/caretakers'),
  security: staffApi('/security-staff'),
};
