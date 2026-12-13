import api, { unwrapData } from './client';

export const authApi = {
  /** When very many people sign in at once they take turns, so this may wait longer than other requests. */
  login: (credentials) => unwrapData(api.post('/auth/login', credentials, { timeout: 90000 })),
  logout: () => unwrapData(api.post('/auth/logout')),
  me: () => unwrapData(api.get('/auth/me')),
  changePassword: (body) => unwrapData(api.patch('/auth/password', body)),
  /** Super admin: remember the organisation open in platform view (restored after a reload). */
  setViewOrganisation: (organisationId) =>
    unwrapData(api.put('/auth/view-organisation', { organisationId: organisationId ?? null })),
};
