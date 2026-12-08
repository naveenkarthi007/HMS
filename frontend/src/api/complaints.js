import api, { cleanParams, unwrap, unwrapData } from './client';

export const complaintsApi = {
  list: (params) => unwrap(api.get('/complaints', { params: cleanParams(params) })),
  get: (id) => unwrapData(api.get(`/complaints/${id}`)),
  create: (body, { onUploadProgress } = {}) => {
    const isFormData = body instanceof FormData;
    return unwrapData(
      api.post('/complaints', body, {
        ...(isFormData
          ? {
              headers: { 'Content-Type': undefined },
              timeout: 120000,
              onUploadProgress,
            }
          : {}),
      }),
    );
  },
  update: (id, body) => unwrapData(api.patch(`/complaints/${id}`, body)),
  getAttachmentBlob: (url) => api.get(url, { responseType: 'blob' }).then((res) => res.data),
};
