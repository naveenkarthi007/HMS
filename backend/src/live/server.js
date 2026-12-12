/**
 * Live updates, part 3: the WebSocket endpoint (`/api/v1/live`, `/hostel/api/v1/live`).
 *
 *  - Sign-in is the app's own access-token cookie; the Origin must be this site or an allowed one.
 *  - The server only sends `{ type, id }` ("leave 12 changed"); the browser then refetches through the REST API.
 *    Anything the browser sends is ignored.
 *  - Before every delivery the sessions behind the sockets are read again from the database, so a revoked
 *    session, a deactivated account or a switched-off role never receives another event.
 *  - One API process is assumed (like the in-memory rate limits). Several would need a shared channel such as
 *    Redis pub/sub between `live/events.js` and this file.
 */
const cookieParser = require('cookie-parser');
const { WebSocketServer, WebSocket } = require('ws');
const { resolveUser } = require('../middleware/authenticate');
const { isTrustedOrigin } = require('../middleware/csrf');
const { identifyRequester } = require('../middleware/rateLimits');
const { loadSessionUsers } = require('../modules/auth/sessions');
const { decodeCookieToken } = require('../utils/cookieCodec');
const { securityLog } = require('../utils/securityLog');
const events = require('./events');
const { findRecipients } = require('./recipients');

const PATHS = new Set(['/api/v1/live', '/hostel/api/v1/live']);
const HEARTBEAT_MS = 25 * 1000;
const SWEEP_MS = 60 * 1000;
const RATE_WINDOW_MS = 60 * 1000;
const MAX_ATTEMPTS = { user: 60, ip: 300 };
const MAX_SOCKETS_PER_USER = 20;
/** A socket is replaced now and then, so an idle tab must still hold a valid (refreshable) sign-in. */
const MAX_AGE_MS = 12 * 3600 * 1000;
/** Close codes the browser acts on: 4401 = check the sign-in, 4000 = just reconnect. */
const CLOSE_SIGNED_OUT = 4401;
const CLOSE_RECONNECT = 4000;

const STATUS_TEXT = { 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found', 429: 'Too Many Requests', 503: 'Service Unavailable' };

const readCookies = cookieParser();

/** The client address as Express sees it (same `trust proxy` setting). */
function clientIp(app, req) {
  const trust = app.get('trust proxy fn');
  const hops = [req.socket.remoteAddress, ...String(req.headers['x-forwarded-for'] || '').split(',').reverse()]
    .map((a) => (a || '').trim())
    .filter(Boolean);
  let index = 0;
  while (index < hops.length - 1 && trust(hops[index], index)) index += 1;
  return hops[index];
}

/** Gives the raw upgrade request the few Express features the shared auth helpers use. */
function prepareRequest(app, req) {
  req.get = (name) => req.headers[name.toLowerCase()];
  Object.defineProperty(req, 'ip', { value: clientIp(app, req), configurable: true });
  req.originalUrl = req.url;
  readCookies(req, {}, () => {});
  for (const name of ['access_token', 'refresh_token']) {
    if (req.cookies[name]) req.cookies[name] = decodeCookieToken(req.cookies[name]);
  }
  identifyRequester(req, {}, () => {});
}

/** The user as REST sees them; a super admin works as org admin of the organisation open in platform view. */
function effectiveUser(user) {
  if (user.role !== 'super_admin') return user;
  return { ...user, role: 'org_admin', organisationId: user.viewOrganisationId, platformView: true };
}

function attachLiveServer(server, app) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024, perMessageDeflate: false });
  const sockets = new Set(); // each: ws.live = { sessionId, userId, organisationId, superAdmin, openedAt, alive }
  let attempts = new Map();
  let windowStart = Date.now();
  let stopping = false;

  function tooManyAttempts(key) {
    if (Date.now() - windowStart > RATE_WINDOW_MS) {
      attempts = new Map();
      windowStart = Date.now();
    }
    const count = (attempts.get(key) || 0) + 1;
    attempts.set(key, count);
    return count > (key.startsWith('user:') ? MAX_ATTEMPTS.user : MAX_ATTEMPTS.ip);
  }

  async function admit(req) {
    prepareRequest(app, req);
    if (tooManyAttempts(req.rateLimitKey)) {
      securityLog('rate_limited', req, { limiter: 'live' });
      return { status: 429 };
    }
    const origin = req.get('origin');
    if (!origin || !isTrustedOrigin(origin, req)) {
      securityLog('live_blocked', req, { reason: origin ? 'untrusted_origin' : 'missing_origin', origin });
      return { status: 403 };
    }
    const { user } = await resolveUser(req);
    if (!user) return { status: 401 };
    if (user.mustChangePassword) return { status: 403 };
    if ([...sockets].filter((ws) => ws.live.userId === user.id).length >= MAX_SOCKETS_PER_USER) return { status: 429 };
    return { user };
  }

  function refuse(socket, status) {
    socket.end(`HTTP/1.1 ${status} ${STATUS_TEXT[status]}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  }

  async function onUpgrade(req, socket, head) {
    const onSocketError = () => socket.destroy();
    socket.on('error', onSocketError);
    if (!PATHS.has(req.url.split('?')[0])) return refuse(socket, 404);
    let result;
    try {
      result = stopping ? { status: 503 } : await admit(req);
    } catch (err) {
      console.error('[live] could not check the sign-in:', err.code || err.message);
      result = { status: 503 };
    }
    if (result.status) return refuse(socket, result.status);
    socket.off('error', onSocketError);
    return wss.handleUpgrade(req, socket, head, (ws) => {
      const { user } = result;
      ws.live = {
        sessionId: user.sessionId,
        userId: user.id,
        organisationId: user.organisationId,
        superAdmin: user.role === 'super_admin',
        openedAt: Date.now(),
        alive: true,
      };
      sockets.add(ws);
      ws.on('pong', () => {
        ws.live.alive = true;
      });
      ws.on('error', () => ws.terminate());
      ws.on('close', () => sockets.delete(ws));
      // The session may have ended between the check above and this moment.
      recheck({ sessionId: user.sessionId });
    });
  }

  /** Reads the sessions of these sockets again; closes the ended ones and returns [ws, user] for the others. */
  async function validate(list) {
    if (!list.length) return [];
    let users;
    try {
      users = await loadSessionUsers([...new Set(list.map((ws) => ws.live.sessionId))]);
    } catch (err) {
      // Not able to tell who is still signed in: let the browsers reconnect, which checks again.
      for (const ws of list) ws.close(CLOSE_RECONNECT, 'reconnect');
      throw err;
    }
    const valid = [];
    for (const ws of list) {
      const user = users.get(ws.live.sessionId);
      if (!user || user.mustChangePassword) ws.close(CLOSE_SIGNED_OUT, 'signed out');
      else if (ws.readyState === WebSocket.OPEN) valid.push([ws, effectiveUser(user)]);
    }
    return valid;
  }

  function recheck({ sessionId, userId, organisationId }) {
    const list = [...sockets].filter(
      ({ live }) =>
        (sessionId && live.sessionId === sessionId) ||
        (userId && live.userId === Number(userId)) ||
        (organisationId && live.organisationId === Number(organisationId)),
    );
    validate(list).catch((err) => console.error('[live] session check failed:', err.code || err.message));
  }

  async function connectedTo(organisationId) {
    const list = [...sockets].filter(({ live }) => live.superAdmin || live.organisationId === organisationId);
    return (await validate(list)).filter(([, user]) => user.organisationId === organisationId);
  }

  const uniqueUsers = (pairs) => [...new Map(pairs.map(([, user]) => [user.id, user])).values()];

  async function deliver(batch) {
    const pairs = await connectedTo(batch.organisationId);
    if (!pairs.length) return;
    const recipients = await findRecipients(uniqueUsers(pairs), {
      ...batch,
      ids: [...batch.ids],
      studentIds: [...batch.studentIds],
      genders: [...batch.genders],
    });
    for (const [ws, user] of pairs) {
      const now = recipients.get(user.id);
      const before = batch.previous.get(user.id);
      if (!now && !before) continue;
      const ids = new Set([...(now || []), ...(before || [])]);
      ws.send(JSON.stringify({ type: batch.type, id: ids.size === 1 ? [...ids][0] : null }));
    }
  }

  // One batch at a time: live updates never compete with requests for every database connection.
  let chain = Promise.resolve();
  events.setHandler({
    deliver(batch) {
      if (!sockets.size) return;
      chain = chain
        .then(() => deliver(batch))
        .catch((err) => console.error('[live] delivery failed:', err.code || err.message));
    },
    recheck,
    async recipients(organisationId, type, ids) {
      if (!sockets.size) return undefined;
      return findRecipients(uniqueUsers(await connectedTo(organisationId)), { type, ids });
    },
  });

  // The protocol ping finds dead browsers; the small message lets the browser notice a dead server.
  const heartbeat = setInterval(() => {
    for (const ws of sockets) {
      if (!ws.live.alive) {
        ws.terminate();
        continue;
      }
      ws.live.alive = false;
      ws.ping();
      ws.send('{"type":"ping"}');
    }
  }, HEARTBEAT_MS).unref();

  // Catches sessions that simply expired, and changes made directly in the database.
  const sweep = setInterval(() => {
    for (const ws of sockets) {
      if (Date.now() - ws.live.openedAt > MAX_AGE_MS) ws.close(CLOSE_RECONNECT, 'reconnect');
    }
    validate([...sockets]).catch((err) => console.error('[live] session check failed:', err.code || err.message));
  }, SWEEP_MS).unref();

  server.on('upgrade', onUpgrade);

  return {
    close() {
      stopping = true;
      events.setHandler(null);
      clearInterval(heartbeat);
      clearInterval(sweep);
      for (const ws of sockets) ws.close(1001, 'server stopping');
      setTimeout(() => sockets.forEach((ws) => ws.terminate()), 2000).unref();
    },
  };
}

module.exports = { attachLiveServer };
