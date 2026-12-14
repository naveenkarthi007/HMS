import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { disciplineApi } from '../api/discipline';
import { useResourceMutation } from './useResourceMutation';

const KEYS = ['discipline'];

export const useDisciplinaryIssues = (params) =>
  useQuery({
    queryKey: ['discipline', 'list', params],
    queryFn: () => disciplineApi.list(params),
    placeholderData: keepPreviousData,
  });

export const useDisciplinaryIssue = (id) =>
  useQuery({
    queryKey: ['discipline', 'detail', id],
    queryFn: () => disciplineApi.get(id),
    enabled: Boolean(id),
  });

/** `{ open, latestId }`: issues waiting for action, and the newest open one reported by somebody else. */
export const useDisciplineSummary = ({ enabled = true, organisationId = null } = {}) =>
  useQuery({
    queryKey: ['discipline', 'summary', organisationId],
    queryFn: disciplineApi.summary,
    enabled,
  });

/** Students whose roll number matches what was typed so far (first 10). */
export const useDisciplineStudents = (search) =>
  useQuery({
    queryKey: ['discipline', 'students', search],
    queryFn: () => disciplineApi.students(search),
    enabled: Boolean(search),
    placeholderData: keepPreviousData,
  });

export const useCreateDisciplinaryIssue = () =>
  useResourceMutation(({ formData, onUploadProgress }) => disciplineApi.create(formData, { onUploadProgress }), KEYS);

export const useDisciplineStep = () =>
  useResourceMutation(({ id, step, ...body }) => disciplineApi.step(id, step, body), KEYS);
