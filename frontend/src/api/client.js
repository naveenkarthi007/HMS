import axios from 'axios';

/**
 * The app is served under Vite's `base` (e.g. /hostel/) and the API lives next to it
 * (/hostel/api/v1), both behind the same origin: cookies stay first-party and no CORS is needed.
 */
const BASE_URL = import.meta.env.BASE_URL || '/';
export const API_BASE = `${BASE_URL.replace(/\/$/, '')}/api/v1`;

/** Refresh the access token this long before it expires. */
const REFRESH_MARGIN_MS = 30 * 1000;

/**
 * Nothing about the session is stored in the browser (no localStorage / sessionStorage):
 * the tokens live in httpOnly cookies and the expiry below only lives in memory.
 * After a reload the app asks the API (`GET /auth/session`) who is signed in.
 */
let accessTokenExpiresAt = null;
export const sessionClock = {
  set(expiresAt) {
    accessTokenExpiresAt = typeof expiresAt === 'number' ? expiresAt : null;
  },
  clear() {
    accessTokenExpiresAt = null;
  },
};

/**
 * Platform view: the organisation a super admin is working in. Kept in memory and sent as
 * `X-Organisation-Id` from organisation pages (everything outside /super/*). The API only
 * honours it for super admins.
 */
let platformOrganisationId = null;
export function setPlatformOrganisation(org) {
  platformOrganisationId = org?.id ?? null;
}

/** Current route inside the app, without the base path (/hostel/admin/x → /admin/x). */
function appPath() {
  const { pathname } = window.location;
  const base = BASE_URL.replace(/\/$/, '');
  return base && pathname.startsWith(base) ? pathname.slice(base.length) || '/' : pathname;
}

const api = axios.create({
  baseURL: API_BASE,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
    // Required by the API on every state-changing request (CSRF defence; see backend middleware/csrf.js).
    'X-Requested-With': 'XMLHttpRequest',
  },
  timeout: 30000,
});

let refreshPromise = null;
let sessionExpiredHandler = null;
let passwordChangeHandler = null;

export function onSessionExpired(handler) {
  sessionExpiredHandler = handler;
}

/** Called when the API says the signed-in user must set a new password first. */
export function onPasswordChangeRequired(handler) {
  passwordChangeHandler = handler;
}

const isAuthUrl = (url = '') => /\/auth\/(login|refresh|logout|session)$/.test(url);

/** Asks the API who is signed in. Never throws for "nobody"; returns `{ authenticated, ... }`. */
export async function fetchSession() {
  const res = await api.get('/auth/session');
  return res.data.data;
}

/**
 * Refreshes the access token once, even when many requests ask at the same time.
 * If the refresh is refused because another tab already rotated the token, the cookies in the
 * browser are already fresh: confirm with /auth/session before giving up on the session.
 */
export function refreshSession() {
  if (!refreshPromise) {
    refreshPromise = api
      // `{}`, not `null`: axios would send the literal body `null`, which express.json() rejects (400).
      .post('/auth/refresh', {})
      .then((res) => {
        sessionClock.set(res.data.data.accessTokenExpiresAt);
        return res.data.data;
      })
      .catch(async (err) => {
        if (err?.response?.status === 401) {
          try {
            const current = await fetchSession();
            if (current.authenticated) {
              sessionClock.set(current.accessTokenExpiresAt);
              return current;
            }
          } catch {
            /* fall through to sign-out */
          }
        }
        sessionClock.clear();
        if (sessionExpiredHandler) sessionExpiredHandler();
        throw err;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

const accessTokenExpiring = () =>
  Boolean(accessTokenExpiresAt) && Date.now() > accessTokenExpiresAt - REFRESH_MARGIN_MS;

/**
 * For background work (live updates): makes sure the sign-in cookie is valid, refreshing it when needed.
 * It asks `/auth/session` first, because `refreshSession` signs the user out when it fails for any reason and
 * a network outage while nobody is clicking must not do that. Throws when the API cannot be reached.
 */
export async function confirmSession({ force = false } = {}) {
  if (!force && !accessTokenExpiring()) return;
  const current = await fetchSession();
  if (current.authenticated && !accessTokenExpiring()) sessionClock.set(current.accessTokenExpiresAt);
  else await refreshSession();
}

api.interceptors.request.use(async (config) => {
  // Proactive refresh: avoid sending a request with an access token we know has expired.
  if (!isAuthUrl(config.url) && accessTokenExpiring()) {
    await refreshSession();
  }
  if (platformOrganisationId && !appPath().startsWith('/super')) {
    config.headers.set('X-Organisation-Id', String(platformOrganisationId));
  }
  return config;
});

// Reactive refresh: on 401 retry the original request once after refreshing.
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;
    const status = error.response?.status;
    const code = error.response?.data?.error?.code;
    if (status === 401 && original && !original._retry && !isAuthUrl(original.url)) {
      original._retry = true;
      await refreshSession();
      return api(original);
    }
    if (status === 403 && code === 'PASSWORD_CHANGE_REQUIRED' && passwordChangeHandler) {
      passwordChangeHandler();
    }
    return Promise.reject(error);
  },
);

/** Drops empty values so the URL only carries active filters. */
export function cleanParams(params = {}) {
  const out = {};
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') out[key] = value;
  }
  return out;
}

/** Returns the `{ data, meta }` envelope of a successful response. */
export const unwrap = (promise) => promise.then((res) => ({ data: res.data.data, meta: res.data.meta }));

/** Returns only `data` of a successful response. */
export const unwrapData = (promise) => promise.then((res) => res.data.data);

/** Export file types offered by every Export button. */
export const EXPORT_FORMATS = [
  { value: 'xlsx', label: 'Excel (.xlsx)', hint: 'Open, sort and filter in Excel' },
  { value: 'pdf', label: 'PDF', hint: 'Ready to print or share' },
];

/**
 * Downloads `GET <path>?format=xlsx|pdf` as a file and returns the number of rows it holds.
 * Exports can take a while for large organisations, hence the longer timeout.
 */
export async function downloadExport(path, params = {}, format = 'xlsx') {
  let res;
  try {
    res = await api.get(path, { params: cleanParams({ ...params, format }), responseType: 'blob', timeout: 120000 });
  } catch (err) {
    // Error bodies arrive as a Blob because of responseType; turn them back into JSON for the message.
    const blob = err?.response?.data;
    if (blob instanceof Blob) {
      try {
        err.response.data = JSON.parse(await blob.text());
      } catch {
        /* keep the original error */
      }
    }
    throw err;
  }
  const disposition = res.headers['content-disposition'] || '';
  const match = disposition.match(/filename="?([^";]+)"?/);
  const filename = match ? match[1].replace(/[^\w.-]/g, '_') : `export.${format}`;
  const url = URL.createObjectURL(res.data);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return Number(res.headers['x-row-count'] ?? 0);
}

/** Posts CSV text (plus any extra fields such as defaultPassword) to `POST <path>`. */
export const uploadCsv = (path, body) => unwrapData(api.post(path, body, { timeout: 120000 }));

export function getErrorMessage(error, fallback = 'Something went wrong') {
  if (error?.response?.data?.error?.message) return error.response.data.error.message;
  if (error?.response?.status === 429) return 'Too many requests. Please wait a moment and try again.';
  if (error?.code === 'ECONNABORTED') return 'The server took too long to respond. Please try again.';
  if (error?.message === 'Network Error') return 'Cannot reach the server. Check your connection and try again.';
  return error?.message || fallback;
}

export function getFieldErrors(error) {
  const details = error?.response?.data?.error?.details;
  return details && typeof details === 'object' && !Array.isArray(details) ? details : {};
}

export default api;
