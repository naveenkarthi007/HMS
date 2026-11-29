import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { auditLogsApi } from '../api/auditLogs';

export const useAuditLogs = (params) =>
  useQuery({
    queryKey: ['audit-logs', params],
    queryFn: () => auditLogsApi.list(params),
    placeholderData: keepPreviousData,
  });
