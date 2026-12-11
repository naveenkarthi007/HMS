import api, { cleanParams, unwrap, unwrapData } from './client';

export const visitorsApi = {
  list: (params) => unwrap(api.get('/visitors', { params: cleanParams(params) })),
  searchStudents: (search) => unwrapData(api.get('/visitors/students', { params: { search } })),
  create: (body) => unwrapData(api.post('/visitors', body)),
  review: ({ id, ...body }) => unwrapData(api.post(`/visitors/${id}/review`, body)),
  cancel: (id) => unwrapData(api.post(`/visitors/${id}/cancel`, {})),
  checkIn: ({ id, ...body }) => unwrapData(api.post(`/visitors/${id}/check-in`, body)),
  checkOut: (id) => unwrapData(api.post(`/visitors/${id}/check-out`, {})),
};

/** Multipart upload of the card form (photos). */
const multipart = { headers: { 'Content-Type': undefined }, timeout: 120000 };
const blob = (path) => api.get(path, { responseType: 'blob' }).then((r) => r.data);

export const smartCardsApi = {
  mine: () => unwrapData(api.get('/smart-cards/mine')),
  submit: (form) => unwrapData(api.post('/smart-cards/requests', form, multipart)),
  requests: (params) => unwrap(api.get('/smart-cards/requests', { params: cleanParams(params) })),
  request: (id) => unwrapData(api.get(`/smart-cards/requests/${id}`)),
  review: ({ id, ...body }) => unwrapData(api.post(`/smart-cards/requests/${id}/review`, body)),
  ofStudent: (studentId) => unwrapData(api.get(`/smart-cards/students/${studentId}`)),
  /** A photo as a Blob (fetched through the API client, so the session and platform view apply). */
  photo: (personId) => blob(`/smart-cards/photos/${personId}`),
};
