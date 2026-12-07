import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { authApi } from '../api/auth';
import { getErrorMessage, setPlatformOrganisation } from '../api/client';

const PlatformViewContext = createContext(null);

/** Optional staff roles the organisation has enabled (from /auth or from an organisations list row). */
const enabledRolesOf = (org) =>
  org.enabledRoles ??
  [org.messManagerEnabled && 'mess_manager', org.caretakerEnabled && 'caretaker'].filter(Boolean);

const pick = (org) =>
  org
    ? {
        id: org.id,
        name: org.name,
        code: org.code,
        logoVersion: org.logoVersion ?? null,
        enabledRoles: enabledRolesOf(org),
      }
    : null;

/**
 * Which organisation a super admin is working in. Held in memory only; the API remembers it on
 * the server-side session so a page reload can restore it (see AuthContext).
 * The API client sends it as `X-Organisation-Id` on organisation pages.
 */
export function PlatformViewProvider({ children }) {
  const [org, setOrg] = useState(null);
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const apply = useCallback((next) => {
    const value = pick(next);
    setPlatformOrganisation(value);
    setOrg(value);
  }, []);

  const enter = useCallback(
    async (next, to = '/admin/dashboard') => {
      let opened;
      try {
        opened = await authApi.setViewOrganisation(next.id);
      } catch (err) {
        toast.error(getErrorMessage(err, 'Could not open this organisation'));
        return;
      }
      // The API's copy carries the organisation's current role switches.
      apply(opened?.viewOrganisation || next);
      queryClient.removeQueries();
      navigate(to);
    },
    [apply, queryClient, navigate],
  );

  const exit = useCallback(
    (to = '/super/dashboard') => {
      apply(null);
      queryClient.removeQueries();
      if (to) navigate(to);
      authApi.setViewOrganisation(null).catch(() => {});
    },
    [apply, queryClient, navigate],
  );

  /** Restore after a reload, or forget on sign-in / sign-out. No API call. */
  const restore = useCallback((next) => apply(next || null), [apply]);
  const reset = useCallback(() => apply(null), [apply]);

  /** After the super admin edits an organisation: refresh the open one (name, logo, role switches). */
  const syncOrganisation = useCallback(
    (updated) => {
      if (updated && org?.id === updated.id) apply(updated);
    },
    [org, apply],
  );

  const value = useMemo(
    () => ({ org, enter, exit, restore, reset, syncOrganisation }),
    [org, enter, exit, restore, reset, syncOrganisation],
  );
  return <PlatformViewContext.Provider value={value}>{children}</PlatformViewContext.Provider>;
}

export function usePlatformView() {
  const ctx = useContext(PlatformViewContext);
  if (!ctx) throw new Error('usePlatformView must be used inside <PlatformViewProvider>');
  return ctx;
}
