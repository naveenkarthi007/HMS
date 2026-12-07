import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { supportStaffApi } from '../api/supportStaff';
import { useResourceMutation } from './useResourceMutation';

const KEYS = ['support-staff'];
const keyOf = (role) => ['support-staff', role];

export const useSupportStaff = (role, params, options = {}) =>
  useQuery({
    queryKey: [...keyOf(role), params],
    queryFn: () => supportStaffApi[role].list(params),
    placeholderData: keepPreviousData,
    ...options,
  });

export const useCreateSupportStaff = (role) => useResourceMutation(supportStaffApi[role].create, KEYS);
export const useUpdateSupportStaff = (role) =>
  useResourceMutation(({ id, ...body }) => supportStaffApi[role].update(id, body), KEYS);
export const useDeleteSupportStaff = (role) =>
  useResourceMutation((id) => supportStaffApi[role].remove(id), KEYS);
