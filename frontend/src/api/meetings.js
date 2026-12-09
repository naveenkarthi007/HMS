import api, { cleanParams, unwrap, unwrapData } from './client';

/** Multipart upload of photos. */
function photoForm(photos) {
  const form = new FormData();
  photos.forEach((file) => form.append('photos', file));
  return form;
}
const multipart = { headers: { 'Content-Type': undefined }, timeout: 120000 };

export const meetingsApi = {
  list: (params) => unwrap(api.get('/meetings', { params: cleanParams(params) })),
  get: (id) => unwrapData(api.get(`/meetings/${id}`)),
  options: () => unwrapData(api.get('/meetings/options')),
  invitees: (params) => unwrapData(api.get('/meetings/invitees', { params: cleanParams(params) })),
  create: (body) => unwrapData(api.post('/meetings', body)),
  update: (id, body) => unwrapData(api.patch(`/meetings/${id}`, body)),
  cancel: (id) => unwrapData(api.post(`/meetings/${id}/cancel`)),

  settings: () => unwrapData(api.get('/meetings/settings')),
  saveSettings: (body) => unwrapData(api.put('/meetings/settings', body)),

  /** The organiser's Start / End OTPs. */
  codes: (id) => unwrapData(api.get(`/meetings/${id}/codes`)),
  /** An invitee enters the Start or End OTP. */
  attend: (id, purpose, code) => unwrapData(api.post(`/meetings/${id}/attend`, { purpose, code })),
  attendance: (id) => unwrapData(api.get(`/meetings/${id}/attendance`)),
  /** The organiser ends the meeting now / moves its end later. */
  end: (id) => unwrapData(api.post(`/meetings/${id}/end`)),
  extend: (id, endsAt) => unwrapData(api.post(`/meetings/${id}/extend`, { endsAt })),
  uploadPhotos: (id, photos) => unwrapData(api.post(`/meetings/${id}/photos`, photoForm(photos), multipart)),
  review: (id, body) => unwrapData(api.post(`/meetings/${id}/review`, body)),
  photos: (id) => unwrapData(api.get(`/meetings/${id}/photos`)),
  /** One photo as a Blob (fetched through the API client so platform view's organisation header is sent). */
  photo: (id, photoId) => api.get(`/meetings/${id}/photos/${photoId}`, { responseType: 'blob' }).then((r) => r.data),
};
