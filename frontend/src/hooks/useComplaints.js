import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { complaintsApi } from '../api/complaints';
import { useResourceMutation } from './useResourceMutation';

const KEYS = ['complaints', 'dashboard'];

export const useComplaints = (params) =>
  useQuery({
    queryKey: ['complaints', params],
    queryFn: () => complaintsApi.list(params),
    placeholderData: keepPreviousData,
  });

export const useCreateComplaint = () =>
  useResourceMutation(
    (payload) =>
      payload?.formData
        ? complaintsApi.create(payload.formData, { onUploadProgress: payload.onUploadProgress })
        : complaintsApi.create(payload),
    KEYS,
  );
export const useUpdateComplaint = () => useResourceMutation(({ id, ...body }) => complaintsApi.update(id, body), KEYS);
