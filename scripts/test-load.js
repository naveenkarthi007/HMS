/**
 * Load test: many students signing in from ONE network address, opening their home page, keeping live updates
 * open and using the app. Nothing is refused when the server is set up for that many people.
 *
 * Run it against a SCRATCH database only: it signs real (seeded) accounts in and posts and deletes one notice.
 *   DB_NAME=hms_audit_test npx knex seed:run                          (in backend/, a fresh seed)
 *   DB_NAME=hms_audit_test PORT=5056 CORS_ORIGINS=http://localhost:5174 node backend/src/server.js
 *   HMS_TEST_PASSWORD=<seed password> node scripts/test-load.js
 *
 * Options (environment): USERS=2000, RAMP_S=0 (sign-ins spread over this many seconds; 0 = the same moment),
 *   USE_S=60 (how long everybody then keeps using the app), THINK_S=15 (a page per person every so many seconds),
 *   BASE_URL, ORG_ID=1, ADMIN_EMAIL=admin@git.edu. The student emails are read from the scratch database.
 */
const path = require('path');

const USERS = Number(process.env.USERS || 2000);
const RAMP_S = Number(process.env.RAMP_S || 0);
const USE_S = Number(process.env.USE_S || 60);
const THINK_S = Number(process.env.THINK_S || 15);
const ROOT = (process.env.BASE_URL || 'http://127.0.0.1:5056').replace(/\/+$/, '');
const BASE = `${ROOT}/hostel/api/v1`;
const LIVE = `${ROOT.replace(/^http/, 'ws')}/hostel/api/v1/live`;
const ORIGIN = process.env.HMS_TEST_ORIGIN || 'http://localhost:5174';
const PASSWORD = process.env.HMS_TEST_PASSWORD;
const DB_NAME = process.env.DB_NAME || 'hms_audit_test';
const ORG_ID = Number(process.env.ORG_ID || 1);
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@git.edu';

if (!PASSWORD || !/test/.test(DB_NAME)) {
  console.error('Set HMS_TEST_PASSWORD to the demo seed password and use a scratch database (*test*).');
  process.exit(1);
}

const backend = path.join(__dirname, '..', 'backend');
process.chdir(backend);
process.env.DB_NAME = DB_NAME;
const { WebSocket } = require('../backend/node_modules/ws');
const { pool } = require('../backend/src/config/db');

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const month = new Date().toISOString().slice(0, 7);
const HOME = [
  '/students/me',
  '/notices?limit=3',
  '/complaints?limit=100',
  '/leaves?limit=100',
  '/outings?limit=100',
  '/applications?limit=1',
  '/applications/booking',
  '/meetings?when=upcoming&limit=3',
  `/mess?month=${month}`,
];
const PAGES = ['/notices?limit=10', '/complaints?limit=10', '/leaves?limit=10', '/outings?limit=10', '/students/me'];

const stats = new Map(); // step → { times, statuses }
function record(step, ms, status) {
  if (!stats.has(step)) stats.set(step, { times: [], statuses: {} });
  const s = stats.get(step);
  s.times.push(ms);
  s.statuses[status] = (s.statuses[status] || 0) + 1;
}

class Browser {
  constructor(email) {
    this.email = email;
    this.cookies = new Map();
    this.noticeAt = [];
  }

  async call(step, method, url, body) {
    const started = performance.now();
    let status;
    let data = null;
    try {
      const res = await fetch(`${BASE}${url}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          Origin: ORIGIN,
          Cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '),
        },
        body: body && JSON.stringify(body),
      });
      for (const cookie of res.headers.getSetCookie()) {
        const pair = cookie.split(';')[0];
        const idx = pair.indexOf('=');
        this.cookies.set(pair.slice(0, idx), pair.slice(idx + 1));
      }
      status = res.status;
      data = await res.json().catch(() => null);
    } catch (err) {
      status = err.cause?.code || err.message;
    }
    if (step) record(step, performance.now() - started, status);
    return { ok: status >= 200 && status < 300, status, data };
  }

  async signIn() {
    await this.call('open app', 'GET', '/auth/session');
    const res = await this.call('sign in', 'POST', '/auth/login', { email: this.email, password: PASSWORD });
    this.signedIn = res.ok;
    return res.ok;
  }

  connect() {
    const started = performance.now();
    return new Promise((resolve) => {
      let settled = false;
      const done = (status) => {
        if (settled) return;
        settled = true;
        record('live updates connect', performance.now() - started, status);
        resolve();
      };
      this.ws = new WebSocket(LIVE, {
        origin: ORIGIN,
        headers: { Cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ') },
      });
      this.ws.on('open', () => done('open'));
      this.ws.on('unexpected-response', (_req, res) => done(res.statusCode));
      this.ws.on('error', (err) => done(err.code || err.message));
      this.ws.on('message', (data) => {
        if (JSON.parse(data).type === 'notice') this.noticeAt.push(performance.now());
      });
    });
  }
}

function report(title) {
  console.log(`\n${title}`);
  for (const [step, { times, statuses }] of stats) {
    times.sort((a, b) => a - b);
    const at = (p) => `${(times[Math.min(times.length - 1, Math.floor(times.length * p))] / 1000).toFixed(2)}s`;
    console.log(
      `  ${step.padEnd(22)} half within ${at(0.5)}, 95% within ${at(0.95)}, slowest ${at(1)}  ${JSON.stringify(statuses)}`,
    );
  }
  stats.clear();
}

async function main() {
  const [rows] = await pool.query(
    `SELECT u.email FROM users u JOIN students s ON s.user_id = u.id
      WHERE u.organisation_id = ? AND u.is_active = 1 AND u.must_change_password = 0 ORDER BY u.id LIMIT ?`,
    [ORG_ID, USERS],
  );
  await pool.end();
  const admin = new Browser(ADMIN_EMAIL);
  if (!(await admin.signIn())) throw new Error('The admin could not sign in');
  stats.clear();

  const people = rows.map((r) => new Browser(r.email));
  console.log(`${people.length} students, one network address, sign-ins ${RAMP_S ? `over ${RAMP_S} s` : 'at the same moment'}`);

  const started = performance.now();
  await Promise.all(
    people.map(async (p, i) => {
      await wait((i / people.length) * RAMP_S * 1000);
      if (!(await p.signIn())) return;
      await Promise.all([...HOME.map((url) => p.call('home page request', 'GET', url)), p.connect()]);
    }),
  );
  const online = people.filter((p) => p.signedIn);
  report(`Signing in: ${online.length} of ${people.length} in, all done after ${((performance.now() - started) / 1000).toFixed(1)}s`);

  const until = performance.now() + USE_S * 1000;
  let count = 0;
  const using = online.map(async (p) => {
    await wait(Math.random() * THINK_S * 1000);
    while (performance.now() < until) {
      count += 1;
      await p.call('page request', 'GET', PAGES[Math.floor(Math.random() * PAGES.length)]);
      await wait(THINK_S * 1000 * (0.5 + Math.random()));
    }
  });
  await wait((USE_S * 1000) / 2);
  const posted = performance.now();
  const notice = await admin.call(null, 'POST', '/notices', {
    title: 'Load test notice',
    body: 'Posted by scripts/test-load.js and deleted again.',
  });
  if (!notice.ok) console.log('  the notice was refused:', JSON.stringify(notice.data));
  await Promise.all(using);
  report(`Using the app: ${online.length} people for ${USE_S}s, ${Math.round(count / USE_S)} requests a second`);

  const heard = online.filter((p) => p.noticeAt.length).map((p) => p.noticeAt[0] - posted).sort((a, b) => a - b);
  const open = online.filter((p) => p.ws?.readyState === WebSocket.OPEN).length;
  console.log(`  live updates: ${open} still connected; a new notice reached ${heard.length} people, the last after ${((heard.at(-1) || 0) / 1000).toFixed(2)}s`);
  if (notice.ok) await admin.call(null, 'DELETE', `/notices/${notice.data.data.id}`);
  people.forEach((p) => p.ws?.terminate());
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => setTimeout(() => process.exit(), 500));
