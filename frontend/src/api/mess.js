import api, { cleanParams, unwrapData } from './client';

export const messApi = {
  month: (params) => unwrapData(api.get('/mess', { params: cleanParams(params) })),
  save: (gender, date, body) => unwrapData(api.put(`/mess/${gender}/${date}`, body)),
  remove: (gender, date) => unwrapData(api.delete(`/mess/${gender}/${date}`)),
};
