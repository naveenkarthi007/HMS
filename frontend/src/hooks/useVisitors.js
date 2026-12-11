import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { smartCardsApi, visitorsApi } from '../api/visitors';
import { useResourceMutation } from './useResourceMutation';

const VISITS = ['visitors'];
const CARDS = ['smart-cards', 'visitors'];

export const useVisitors = (params) =>
  useQuery({
    queryKey: ['visitors', params],
    queryFn: () => visitorsApi.list(params),
    placeholderData: keepPreviousData,
  });

export const useStudentSearch = (search) =>
  useQuery({
    queryKey: ['visitors', 'students', search],
    queryFn: () => visitorsApi.searchStudents(search),
    enabled: search.trim().length >= 2,
  });

export const useCreateVisit = () => useResourceMutation(visitorsApi.create, VISITS);
export const useReviewVisit = () => useResourceMutation(visitorsApi.review, VISITS);
export const useCancelVisit = () => useResourceMutation(visitorsApi.cancel, VISITS);
export const useCheckInVisit = () => useResourceMutation(visitorsApi.checkIn, VISITS);
export const useCheckOutVisit = () => useResourceMutation(visitorsApi.checkOut, VISITS);

export const useMySmartCard = (options = {}) =>
  useQuery({ queryKey: ['smart-cards', 'mine'], queryFn: smartCardsApi.mine, ...options });

export const useCardRequests = (params) =>
  useQuery({
    queryKey: ['smart-cards', 'requests', params],
    queryFn: () => smartCardsApi.requests(params),
    placeholderData: keepPreviousData,
  });

export const useCardRequest = (id) =>
  useQuery({
    queryKey: ['smart-cards', 'request', id],
    queryFn: () => smartCardsApi.request(id),
    enabled: Boolean(id),
  });

export const useStudentCard = (studentId) =>
  useQuery({
    queryKey: ['smart-cards', 'student', studentId],
    queryFn: () => smartCardsApi.ofStudent(studentId),
    enabled: Boolean(studentId),
  });

export const useSubmitCard = () => useResourceMutation(smartCardsApi.submit, CARDS);
export const useReviewCard = () => useResourceMutation(smartCardsApi.review, CARDS);
