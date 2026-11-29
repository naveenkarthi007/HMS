const env = require('../../config/env');
const service = require('./service');
const authenticate = require('../../middleware/authenticate');
const { sendData } = require('../../utils/pagination');
const { encodeCookieToken } = require('../../utils/cookieCodec');

const ACCESS_COOKIE = 'access_token';
const REFRESH_COOKIE = 'refresh_token';

/**
 * Cookies use path '/' with HttpOnly + SameSite=Strict + Secure (in production) so they work
 * reliably both directly (/api/v1) and behind reverse proxies (/hostel/api/v1) even if the
 * proxy strips the /hostel prefix before forwarding.
 */
function cookiePaths() {
  return { access: '/', refresh: '/' };
}

function cookieOptions(path, maxAge) {
  return { httpOnly: true, secure: env.cookieSecure, sameSite: 'strict', path, maxAge };
}

/** Cookies set by older versions (path "/api/v1", "/api/v1/auth", "/hostel/api/v1"); removed so they don't shadow. */
function clearLegacyCookies(res) {
  const legacy = { httpOnly: true, secure: env.cookieSecure, sameSite: 'strict' };
  for (const p of ['/api/v1', '/api/v1/auth', '/hostel/api/v1', '/hostel/api/v1/auth']) {
    res.clearCookie(ACCESS_COOKIE, { ...legacy, path: p });
    res.clearCookie(REFRESH_COOKIE, { ...legacy, path: p });
  }
  res.clearCookie(ACCESS_COOKIE, { httpOnly: true, secure: env.cookieSecure, sameSite: 'lax', path: '/' });
  res.clearCookie(REFRESH_COOKIE, { httpOnly: true, secure: env.cookieSecure, sameSite: 'lax', path: '/' });
}

function setAuthCookies(req, res, { access, refresh }) {
  const paths = cookiePaths(req);
  clearLegacyCookies(res);
  res.cookie(
    ACCESS_COOKIE,
    encodeCookieToken(access.token),
    cookieOptions(paths.access, env.ACCESS_TOKEN_TTL_MINUTES * 60 * 1000),
  );
  res.cookie(
    REFRESH_COOKIE,
    encodeCookieToken(refresh.token),
    cookieOptions(paths.refresh, Math.max(0, new Date(refresh.expiresAt).getTime() - Date.now())),
  );
}

function clearAuthCookies(req, res) {
  const paths = cookiePaths(req);
  clearLegacyCookies(res);
  res.clearCookie(ACCESS_COOKIE, cookieOptions(paths.access));
  res.clearCookie(REFRESH_COOKIE, cookieOptions(paths.refresh));
}

function sessionPayload(result) {
  return {
    user: result.user,
    accessTokenExpiresAt: result.access.expiresAt,
    viewOrganisation: result.viewOrganisation ?? null,
  };
}

async function login(req, res) {
  const result = await service.login(req.body, req);
  setAuthCookies(req, res, result);
  sendData(res, sessionPayload(result));
}

async function refresh(req, res) {
  try {
    const result = await service.refresh(req.cookies?.[REFRESH_COOKIE], req);
    setAuthCookies(req, res, result);
    sendData(res, sessionPayload(result));
  } catch (err) {
    // A lost race between tabs must not delete the cookies the other tab just received.
    if (err.code !== 'REFRESH_TOKEN_ROTATED') clearAuthCookies(req, res);
    throw err;
  }
}

async function logout(req, res) {
  await service.logout({ refreshToken: req.cookies?.[REFRESH_COOKIE], accessToken: req.cookies?.[ACCESS_COOKIE] });
  clearAuthCookies(req, res);
  sendData(res, { loggedOut: true });
}

/**
 * First load of the app. Always 200: tells the client who is signed in, or whether a refresh
 * cookie is present so it can try to resume the session.
 */
async function session(req, res) {
  const { user } = await authenticate.resolveUser(req);
  if (!user) {
    sendData(res, { authenticated: false, canRefresh: Boolean(req.cookies?.[REFRESH_COOKIE]) });
    return;
  }
  const current = await service.currentSession(user, req.cookies?.[ACCESS_COOKIE]);
  if (!current) {
    sendData(res, { authenticated: false, canRefresh: false });
    return;
  }
  sendData(res, { authenticated: true, ...current });
}

async function me(req, res) {
  sendData(res, await service.me(req.user));
}

async function changePassword(req, res) {
  const result = await service.changePassword(req.user, req.body, req);
  setAuthCookies(req, res, result);
  sendData(res, { updated: true, user: result.user, accessTokenExpiresAt: result.access.expiresAt });
}

async function setViewOrganisation(req, res) {
  sendData(res, await service.setViewOrganisation(req.user, req.body.organisationId));
}

module.exports = { login, refresh, logout, session, me, changePassword, setViewOrganisation };
