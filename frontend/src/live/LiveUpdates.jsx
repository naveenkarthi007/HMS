import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../context/AuthContext';
import { openLiveConnection } from './connection';

/** Which cached data (first part of the query key) each kind of change makes stale. */
const STALE_KEYS = {
  leave: ['leaves', 'attendance', 'dashboard', 'dashboard-detail'],
  outing: ['outings', 'dashboard', 'dashboard-detail'],
  visitor: ['visitors', 'dashboard'],
  discipline: ['discipline'],
  complaint: ['complaints', 'dashboard', 'dashboard-detail'],
  application: ['applications', 'dashboard', 'dashboard-detail'],
  booking: ['applications'],
  // Moving a student changes which records their staff can see, not only the rooms.
  allocation: [
    'allocations',
    'applications',
    'students',
    'rooms',
    'hostels',
    'attendance',
    'complaints',
    'discipline',
    'leaves',
    'mess',
    'notices',
    'outings',
    'smart-cards',
    'visitors',
    'dashboard',
    'dashboard-detail',
  ],
  room: ['rooms', 'hostels', 'students', 'allocations', 'dashboard', 'dashboard-detail'],
  'smart-card': ['smart-cards', 'visitors'],
  notice: ['notices', 'dashboard'],
  meeting: ['meetings'],
  attendance: ['attendance', 'students', 'dashboard', 'dashboard-detail'],
  mess: ['mess', 'dashboard'],
};

/** Changes that reach many people at once: each browser waits a random moment so they do not all refetch together. */
const BROADCAST = new Set(['notice', 'meeting', 'mess', 'booking']);
const SPREAD_MS = 3000;
const MERGE_MS = 300;
/** At most one round of refetching in this time, however many changes arrive. */
const MIN_INTERVAL_MS = 3000;

/**
 * Live updates: the server says "leave 12 changed" and the screens showing leaves refetch through the normal API.
 * Renders nothing. Without a connection the app works as before (refetch on mount, focus and reconnect).
 */
export default function LiveUpdates() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const userId = user && !user.mustChangePassword ? user.id : null;

  useEffect(() => {
    if (!userId) return undefined;
    let stale = new Set();
    let everything = false;
    let dueAt = Infinity;
    let lastRun = 0;
    let timer = null;

    function refetch() {
      const keys = stale;
      const all = everything;
      stale = new Set();
      everything = false;
      dueAt = Infinity;
      lastRun = Date.now();
      queryClient.invalidateQueries({
        predicate: ({ queryKey }) => all || keys.has(queryKey[0]),
        // A hidden tab refetches when it is looked at again (refetchOnWindowFocus).
        refetchType: document.hidden ? 'none' : 'active',
      });
    }

    function schedule(delay) {
      const next = Math.max(Date.now() + delay, lastRun + MIN_INTERVAL_MS);
      if (next >= dueAt) return;
      dueAt = next;
      clearTimeout(timer);
      timer = setTimeout(refetch, next - Date.now());
    }

    const close = openLiveConnection({
      onEvent({ type }) {
        const keys = STALE_KEYS[type];
        if (!keys) return;
        keys.forEach((key) => stale.add(key));
        schedule(MERGE_MS + (BROADCAST.has(type) ? Math.random() * SPREAD_MS : 0));
      },
      onGap() {
        everything = true;
        schedule(Math.random() * SPREAD_MS);
      },
    });
    return () => {
      close();
      clearTimeout(timer);
    };
  }, [queryClient, userId]);

  return null;
}
