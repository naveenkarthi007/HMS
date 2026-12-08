import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { messApi } from '../api/mess';
import { useResourceMutation } from './useResourceMutation';

export const useMessMonth = (params, options = {}) =>
  useQuery({
    queryKey: ['mess', params],
    queryFn: () => messApi.month(params),
    placeholderData: keepPreviousData,
    ...options,
  });

export const useSaveMenu = () =>
  useResourceMutation(({ gender, date, ...body }) => messApi.save(gender, date, body), ['mess']);
export const useDeleteMenu = () =>
  useResourceMutation(({ gender, date }) => messApi.remove(gender, date), ['mess']);
