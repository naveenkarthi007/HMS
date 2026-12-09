import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { meetingsApi } from '../api/meetings';
import { useResourceMutation } from './useResourceMutation';

const KEYS = ['meetings'];

export const useMeetings = (params, options = {}) =>
  useQuery({
    queryKey: ['meetings', 'list', params],
    queryFn: () => meetingsApi.list(params),
    placeholderData: keepPreviousData,
    ...options,
  });

/** One meeting (details page); refreshed every 30 s so windows open on time. */
export const useMeeting = (id, options = {}) =>
  useQuery({
    queryKey: ['meetings', 'one', id],
    queryFn: () => meetingsApi.get(id),
    refetchInterval: 30000,
    ...options,
  });

export const useMeetingOptions = (options = {}) =>
  useQuery({ queryKey: ['meetings', 'options'], queryFn: meetingsApi.options, staleTime: 60_000, ...options });

export const useMeetingInvitees = (search, options = {}) =>
  useQuery({
    queryKey: ['meetings', 'invitees', search],
    queryFn: () => meetingsApi.invitees({ search, limit: 20 }),
    placeholderData: keepPreviousData,
    ...options,
  });

export const useCreateMeeting = () => useResourceMutation(meetingsApi.create, KEYS);
export const useUpdateMeeting = () => useResourceMutation(({ id, ...body }) => meetingsApi.update(id, body), KEYS);
export const useCancelMeeting = () => useResourceMutation((id) => meetingsApi.cancel(id), KEYS);

export const useMeetingSettings = (options = {}) =>
  useQuery({ queryKey: ['meetings', 'settings'], queryFn: meetingsApi.settings, ...options });
export const useSaveMeetingSettings = () => useResourceMutation(meetingsApi.saveSettings, KEYS);

export const useMeetingPhotos = (id, options = {}) =>
  useQuery({ queryKey: ['meetings', 'photos', id], queryFn: () => meetingsApi.photos(id), ...options });

export const useMeetingCodes = (id, options = {}) =>
  useQuery({ queryKey: ['meetings', 'codes', id], queryFn: () => meetingsApi.codes(id), staleTime: 0, ...options });
export const useMeetingAttendance = (id, options = {}) =>
  useQuery({ queryKey: ['meetings', 'attendance', id], queryFn: () => meetingsApi.attendance(id), ...options });

// Errors are shown inside the dialogs, so these are silent.
export const useAttendMeeting = () =>
  useResourceMutation(({ id, purpose, code }) => meetingsApi.attend(id, purpose, code), KEYS, { silent: true });
export const useUploadMeetingPhotos = () =>
  useResourceMutation(({ id, photos }) => meetingsApi.uploadPhotos(id, photos), KEYS, { silent: true });
export const useReviewMeeting = () =>
  useResourceMutation(({ id, ...body }) => meetingsApi.review(id, body), KEYS, { silent: true });
export const useEndMeeting = () => useResourceMutation((id) => meetingsApi.end(id), KEYS);
export const useExtendMeeting = () =>
  useResourceMutation(({ id, endsAt }) => meetingsApi.extend(id, endsAt), KEYS, { silent: true });
