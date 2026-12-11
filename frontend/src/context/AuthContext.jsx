import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { authApi } from '../api/auth';
import { fetchSession, onPasswordChangeRequired, onSessionExpired, refreshSession, sessionClock } from '../api/client';
import { usePlatformView } from './PlatformViewContext';

const AuthContext = createContext(null);

export const ROLE_HOME = {
  super_admin: '/super/dashboard',
  org_admin: '/admin/dashboard',
  boys_hostel_manager: '/admin/dashboard',
  girls_hostel_manager: '/admin/dashboard',
  warden: '/warden/dashboard',
  mess_manager: '/mess-manager/dashboard',
  caretaker: '/caretaker/dashboard',
  security: '/security/visitors',
  student: '/student/home',
};

/**
 * Who is signed in. Nothing is persisted in the browser: on every page load the API is asked
 * (`GET /auth/session`, then a token refresh if only the refresh cookie is left).
 */
export function AuthProvider({ children }) {
  const queryClient = useQueryClient();
  const { reset: resetPlatformView, restore: restorePlatformView } = usePlatformView();
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState('loading');
  const bootstrapped = useRef(false);

  /** Drops everything that belonged to the previous user: session clock, platform view, cached data. */
  const signedOut = useCallback(() => {
    sessionClock.clear();
    resetPlatformView();
    setUser(null);
    setStatus('anonymous');
    queryClient.clear();
  }, [queryClient, resetPlatformView]);

  const signedIn = useCallback(
    (data) => {
      sessionClock.set(data.accessTokenExpiresAt);
      restorePlatformView(data.user?.role === 'super_admin' ? data.viewOrganisation : null);
      setUser(data.user);
      setStatus('authenticated');
    },
    [restorePlatformView],
  );

  useEffect(() => {
    onSessionExpired(signedOut);
    onPasswordChangeRequired(() => setUser((current) => (current ? { ...current, mustChangePassword: true } : current)));
    return () => {
      onSessionExpired(null);
      onPasswordChangeRequired(null);
    };
  }, [signedOut]);

  // Restore the session on first load (the httpOnly cookies are the only state).
  useEffect(() => {
    if (bootstrapped.current) return;
    bootstrapped.current = true;
    (async () => {
      try {
        let current = await fetchSession();
        if (!current.authenticated && current.canRefresh) {
          current = { authenticated: true, ...(await refreshSession()) };
        }
        if (current.authenticated && current.user) signedIn(current);
        else signedOut();
      } catch {
        signedOut();
      }
    })();
  }, [signedIn, signedOut]);

  const login = useCallback(
    async (credentials) => {
      const result = await authApi.login(credentials);
      queryClient.clear();
      signedIn(result);
      return result.user;
    },
    [queryClient, signedIn],
  );

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      signedOut();
    }
  }, [signedOut]);

  /** After a password change the API returns fresh tokens and the updated user. */
  const passwordChanged = useCallback((result) => {
    sessionClock.set(result.accessTokenExpiresAt);
    setUser(result.user);
  }, []);

  const value = useMemo(
    () => ({ user, status, isAuthenticated: status === 'authenticated', login, logout, setUser, passwordChanged }),
    [user, status, login, logout, passwordChanged],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
