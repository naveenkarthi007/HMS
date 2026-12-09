import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { reportsApi } from '../api/reports';

export const useReportPeople = (params) =>
  useQuery({
    queryKey: ['reports', 'people', params],
    queryFn: () => reportsApi.people(params),
    placeholderData: keepPreviousData,
  });

export const usePersonReport = (id) =>
  useQuery({ queryKey: ['reports', 'person', id], queryFn: () => reportsApi.report(id), enabled: Boolean(id) });
