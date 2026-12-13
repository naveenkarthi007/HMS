/**
 * API test for live updates (WebSocket /hostel/api/v1/live).
 *
 * Run it against a SCRATCH database only: it creates records, switches roles off and signs people out.
 *   DB_NAME=hms_audit_test npx knex seed:run                          (in backend/, a fresh seed)
 *   DB_NAME=hms_audit_test PORT=5055 CORS_ORIGINS=http://localhost:5174 node backend/src/server.js
 *   HMS_TEST_PASSWORD=<seed password> node scripts/test-live.js [baseUrl]
 */
const { WebSocket } = require('../backend/node_modules/ws');

const ROOT = (process.argv[2] || 'http://localhost:5055').replace(/\/+$/, '');
const BASE = `${ROOT}/hostel/api/v1`;
const LIVE = `${ROOT.replace(/^http/, 'ws')}/hostel/api/v1/live`;
const ORIGIN = process.env.HMS_TEST_ORIGIN || 'http://localhost:5174';
const PASSWORD = process.env.HMS_TEST_PASSWORD;
/** Long enough for the 50 ms batching and the scope queries. */
const SETTLE_MS = 600;

if (!PASSWORD) {
  console.error('Set HMS_TEST_PASSWORD to the demo seed password.');
  process.exit(1);
}

let passed = 0;
let failed = 0;

function check(name, condition, detail = '') {
  if (condition) {
    passed += 1;
    console.log(`  ok   ${name}`);
  } else {
    failed += 1;
    console.log(`  FAIL ${name}${detail ? ` (${detail})` : ''}`);
  }
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class Client {
  constructor(name) {
    this.name = name;
    this.cookies = new Map();
    this.events = [];
    this.closeCode = null;
  }

  get cookieHeader() {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
  }

  async request(method, path, body, headers = {}) {
    const res = await fetch(`${BASE}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        Origin: ORIGIN,
        Cookie: this.cookieHeader,
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const cookie of res.headers.getSetCookie?.() ?? []) {
      const [pair] = cookie.split(';');
      const idx = pair.indexOf('=');
      if (pair.slice(idx + 1)) this.cookies.set(pair.slice(0, idx), pair.slice(idx + 1));
      else this.cookies.delete(pair.slice(0, idx));
    }
    return { status: res.status, body: await res.json().catch(() => null) };
  }

  async must(method, path, body, headers) {
    const res = await this.request(method, path, body, headers);
    if (res.status >= 300) throw new Error(`${this.name} ${method} ${path}: ${res.status} ${JSON.stringify(res.body)}`);
    return res.body.data;
  }

  async login(email) {
    this.user = (await this.must('POST', '/auth/login', { email, password: PASSWORD })).user;
    return this;
  }

  async listen() {
    const result = await connect({ Cookie: this.cookieHeader, Origin: ORIGIN });
    if (!result.ws) throw new Error(`${this.name} could not connect: ${result.status}`);
    this.ws = result.ws;
    this.closeCode = null;
    this.ws.on('message', (raw) => {
      const event = JSON.parse(raw);
      if (event.type !== 'ping') this.events.push(event);
    });
    this.ws.on('close', (code) => {
      this.closeCode = code;
    });
    return this;
  }

  got(type, id) {
    return this.events.some((e) => e.type === type && (id === undefined || e.id === id));
  }
}

/** Resolves with `{ ws }` or, when the handshake is refused, `{ status }`. */
function connect(headers, url = LIVE) {
  return new Promise((resolve) => {
    const ws = new WebSocket(url, { headers });
    ws.on('open', () => resolve({ ws }));
    ws.on('unexpected-response', (_req, res) => {
      resolve({ status: res.statusCode });
      ws.terminate();
    });
    ws.on('error', (err) => resolve({ status: err.code || 0 }));
  });
}

const signIn = (name, email) => new Client(name).login(email);
const day = (n) => new Date(Date.now() + n * 86400 * 1000).toISOString().slice(0, 10);
const hour = (n) => new Date(Date.now() + n * 3600 * 1000).toISOString();

async function main() {
  console.log(`API: ${BASE}\n`);
  const everyone = [];
  for (const [name, email] of [
    ['admin', 'admin@git.edu'],
    ['boys manager', 'boys.manager@git.edu'],
    ['girls manager', 'girls.manager@git.edu'],
    ['male warden', 'warden.male@git.edu'],
    ['female warden', 'warden.female@git.edu'],
    ['security', 'security@git.edu'],
    ['boys caretaker', 'caretaker.boys@git.edu'],
    ['boys mess manager', 'mess.manager@git.edu'],
    ['boy', 'student01@git.edu'],
    ['other boy', process.env.HMS_TEST_BOY2 || 'student0002@git.edu'],
    ['girl', process.env.HMS_TEST_GIRL || 'student1501@git.edu'],
    ['RCE admin', 'admin@rce.edu'],
    ['RCE boy', 'student01@rce.edu'],
    ['super admin', 'super@hms.dev'],
  ]) {
    everyone.push(await signIn(name, email));
  }
  const [admin, managerM, managerF, wardenM, wardenF, security, caretakerM, messM, ...rest] = everyone;
  const [boy, boy2, girl, otherAdmin, otherBoy, superAdmin] = rest;

  console.log('Connecting');
  const good = { Cookie: boy.cookieHeader, Origin: ORIGIN };
  check('no sign-in is refused', (await connect({ Origin: ORIGIN })).status === 401);
  check('a made-up cookie is refused', (await connect({ Origin: ORIGIN, Cookie: 'access_token=abc' })).status === 401);
  const refreshOnly = `refresh_token=${boy.cookies.get('refresh_token')}`;
  check('a refresh token alone is refused', (await connect({ Origin: ORIGIN, Cookie: refreshOnly })).status === 401);
  check('another site is refused', (await connect({ ...good, Origin: 'https://evil.example' })).status === 403);
  check('"null" origin is refused', (await connect({ ...good, Origin: 'null' })).status === 403);
  check('no origin is refused', (await connect({ Cookie: good.Cookie })).status === 403);
  const tokenInUrl = `${LIVE}?access_token=${encodeURIComponent(boy.cookies.get('access_token'))}`;
  check('a token in the URL does not work', (await connect({ Origin: ORIGIN }, tokenInUrl)).status === 401);
  check('other paths are refused', (await connect(good, LIVE.replace('/live', '/leaves'))).status === 404);
  const sameSite = await connect({ Cookie: good.Cookie, Origin: ROOT });
  check('the API’s own host is accepted', Boolean(sameSite.ws));
  sameSite.ws?.close();
  for (const client of everyone) await client.listen();
  check('every role can connect', everyone.every((c) => c.ws.readyState === WebSocket.OPEN));

  /** Runs `action`, waits, and compares who heard about it with `expected`. */
  async function expectOnly(name, type, expected, action) {
    for (const client of everyone) client.events = [];
    const id = await action();
    await wait(SETTLE_MS);
    const heard = everyone.filter((c) => c.got(type, id)).map((c) => c.name);
    const wanted = expected.map((c) => c.name);
    const same = heard.length === wanted.length && wanted.every((n) => heard.includes(n));
    check(name, same, `heard: ${heard.join(', ') || 'nobody'}; expected: ${wanted.join(', ') || 'nobody'}`);
    return id;
  }

  console.log('\nWho hears what');
  const boysStaff = [admin, managerM, wardenM];
  const girlsStaff = [admin, managerF, wardenF];
  const leaveId = await expectOnly('a boy’s new leave', 'leave', [...boysStaff, boy], async () =>
    (await boy.must('POST', '/leaves', { fromDate: day(200), toDate: day(201), reason: 'Live update test' })).id);
  check(
    'the message holds only the type and the id',
    admin.events.every((e) => JSON.stringify(Object.keys(e).sort()) === '["id","type"]'),
    JSON.stringify(admin.events),
  );
  await expectOnly('its approval', 'leave', [...boysStaff, boy], async () =>
    (await wardenM.must('POST', `/leaves/${leaveId}/review`, { status: 'approved' })).id);
  const cancelled = await boy.must('POST', '/leaves', { fromDate: day(210), toDate: day(211), reason: 'To be cancelled' });
  await wait(SETTLE_MS);
  await expectOnly('a cancelled (deleted) leave', 'leave', [...boysStaff, boy], async () => {
    await boy.must('DELETE', `/leaves/${cancelled.id}`);
    return cancelled.id;
  });
  await expectOnly('a girl’s new leave', 'leave', [...girlsStaff, girl], async () =>
    (await girl.must('POST', '/leaves', { fromDate: day(200), toDate: day(201), reason: 'Live update test' })).id);
  const outing = await expectOnly('an outing', 'outing', [...boysStaff, boy], async () =>
    (await boy.must('POST', '/outings', {
      destination: 'Library', reason: 'Books', outAt: hour(2400), expectedReturnAt: hour(2403),
    })).id);
  check('an outing needs no approval', (await boy.must('GET', `/outings/${outing}`)).status === 'approved');
  await expectOnly('marking the student out', 'outing', [...boysStaff, boy], async () =>
    (await wardenM.must('POST', `/outings/${outing}/check-out`)).id);
  const visit = await expectOnly('a visitor request (with Security)', 'visitor', [...boysStaff, security, boy], async () =>
    (await boy.must('POST', '/visitors', {
      visitorName: 'Live Test', visitorPhone: '9000012345', relation: 'father',
    })).id);
  await expectOnly('checking the visitor in, with no approval', 'visitor', [...boysStaff, security, boy], async () =>
    (await security.must('POST', `/visitors/${visit}/check-in`, { idType: 'voter_id', idLast4: 'AB12' })).id);

  const me = await boy.must('GET', '/students/me');
  const caretakerSees = (await caretakerM.request('GET', `/students/${boy.user.studentId}`)).status === 200;
  const complaint = await boy.request('POST', '/complaints', {
    category: 'electrical', title: 'Live test lamp', description: 'The lamp is broken.',
  });
  if (complaint.status < 300) {
    await wait(SETTLE_MS);
    await expectOnly(
      `a complaint (caretaker ${caretakerSees ? 'assigned' : 'not assigned'})`,
      'complaint',
      [...boysStaff, boy, ...(caretakerSees ? [caretakerM] : [])],
      async () => (await admin.must('PATCH', `/complaints/${complaint.body.data.id}`, { status: 'in_progress' })).id,
    );
  } else check('a complaint can be raised', false, `${complaint.status} ${JSON.stringify(complaint.body)}`);

  console.log('\nNotices, menus, attendance, rooms');
  const noticeBody = {
    title: 'Live notice', body: 'For the boys only.', category: 'general', targetType: 'all', audienceGender: 'male',
  };
  const notice = await expectOnly('a notice for boys', 'notice', [...boysStaff, boy, boy2], async () =>
    (await admin.must('POST', '/notices', noticeBody)).id);
  await expectOnly(
    'retargeted to girls: both sides hear about it',
    'notice',
    [admin, managerM, managerF, wardenM, wardenF, boy, boy2, girl],
    async () => (await admin.must('PATCH', `/notices/${notice}`, { ...noticeBody, audienceGender: 'female' })).id,
  );
  await expectOnly('deleted: only those who saw it', 'notice', [...girlsStaff, girl], async () => {
    await admin.must('DELETE', `/notices/${notice}`);
    return notice;
  });
  await expectOnly('a scheduled notice does not reach students yet', 'notice', boysStaff, async () =>
    (await admin.must('POST', '/notices', { ...noticeBody, startsAt: hour(24), expiresAt: hour(48) })).id);
  await expectOnly('the boys’ mess menu', 'mess', [...boysStaff, messM, boy, boy2], async () => {
    await messM.must('PUT', `/mess/male/${day(1)}`, { breakfast: 'Idli', lunch: 'Rice', snacks: 'Tea', dinner: 'Roti' });
    return null;
  });
  const allocation = (
    await admin.must('GET', `/allocations?status=active&search=${encodeURIComponent(me.registerNo)}`)
  ).find((a) => a.studentId === boy.user.studentId);
  await expectOnly('attendance of one boy', 'attendance', [...boysStaff, boy], async () => {
    await wardenM.must('POST', '/attendance', {
      hostelId: allocation.hostelId, date: day(0), records: [{ studentId: boy.user.studentId, status: 'present' }],
    });
    return null;
  });
  const roomMates = [boy];
  if ((await admin.must('GET', `/rooms/${allocation.roomId}`)).residents.some((r) => r.studentId === boy2.user.studentId)) {
    roomMates.push(boy2);
  }
  await expectOnly(
    'a room change reaches its residents and their staff',
    'room',
    [...boysStaff, ...roomMates, ...(caretakerSees ? [caretakerM] : [])],
    async () => (await admin.must('PATCH', `/rooms/${allocation.roomId}`, { status: 'active' })).id,
  );

  console.log('\nMeetings');
  const codes = { startCode: '482913', endCode: '735106' };
  const meeting = await wardenM.request('POST', '/meetings', {
    title: 'Live meeting', startsAt: hour(30), endsAt: hour(31), ...codes,
    audience: [{ type: 'user', userId: boy.user.id }],
  });
  if (meeting.status < 300) {
    const id = meeting.body.data.id;
    await wait(SETTLE_MS);
    await expectOnly('cancelling a warden’s meeting: its staff and the invited boy', 'meeting', [...boysStaff, boy], async () => {
      await wardenM.must('POST', `/meetings/${id}/cancel`);
      return id;
    });
  } else check('a meeting can be created', false, JSON.stringify(meeting.body));

  console.log('\nRolled back');
  const free = (await admin.must('GET', '/students?gender=male&limit=100')).find((s) => !s.roomNumber && !s.hostelName && s.isActive !== false);
  const rooms = await admin.must('GET', `/rooms?hostelId=${allocation.hostelId}&limit=100`);
  const open = await admin.must('POST', '/rooms', {
    hostelId: allocation.hostelId, roomNumber: `L${Date.now() % 100000}`, floor: 1, capacity: 2, roomType: 'double',
  });
  await wait(SETTLE_MS);
  for (const client of everyone) client.events = [];
  const bad = await admin.request('POST', '/allocations/import', {
    csv: [
      'register_no,hostel_code,room_number,start_date',
      `${free.registerNo},${open.hostelCode},${open.roomNumber},${day(0)}`,
      `${me.registerNo},${open.hostelCode},${open.roomNumber},${day(0)}`,
    ].join('\n'),
  });
  await wait(SETTLE_MS);
  check('an import that fails half-way is refused', bad.status === 400, `${bad.status} ${JSON.stringify(bad.body)}`);
  check('and sends no events at all', everyone.every((c) => c.events.length === 0), JSON.stringify(everyone.map((c) => c.events)));

  console.log('\nWarden assignments');
  const wardenId = wardenM.user.id;
  const others = rooms.find((r) => r.id !== allocation.roomId);
  const assign = (assignments) =>
    admin.must('PUT', `/wardens/${wardenId}/hostels`, { hostelIds: [allocation.hostelId], assignments });
  await assign([{ hostelId: allocation.hostelId, scopeType: 'room', roomNumber: others.roomNumber }]);
  await expectOnly('a warden of another room hears nothing, with no reconnect', 'leave', [admin, managerM, boy], async () =>
    (await boy.must('POST', '/leaves', { fromDate: day(220), toDate: day(221), reason: 'Scope test' })).id);
  await assign([{ hostelId: allocation.hostelId, scopeType: 'hostel' }]);
  await expectOnly('assigned again, the warden hears it', 'leave', [...boysStaff, boy], async () =>
    (await boy.must('POST', '/leaves', { fromDate: day(230), toDate: day(231), reason: 'Scope test' })).id);

  console.log('\nPlatform view');
  const git = boy.user.organisation.id;
  await superAdmin.must('PUT', '/auth/view-organisation', { organisationId: git });
  await expectOnly('the super admin hears the open organisation', 'leave', [...boysStaff, boy, superAdmin], async () =>
    (await boy.must('POST', '/leaves', { fromDate: day(240), toDate: day(241), reason: 'View test' })).id);
  await expectOnly('but not another one', 'leave', [otherAdmin, otherBoy], async () =>
    (await otherBoy.must('POST', '/leaves', { fromDate: day(240), toDate: day(241), reason: 'View test' })).id);
  await superAdmin.must('PUT', '/auth/view-organisation', { organisationId: null });

  const girlsBed = (
    await admin.must('GET', `/allocations?status=active&search=${encodeURIComponent((await girl.must('GET', '/students/me')).registerNo)}`)
  ).find((a) => a.studentId === girl.user.studentId);
  await expectOnly('a girl leaving her room', 'allocation', [...girlsStaff, girl], async () =>
    (await admin.must('POST', `/allocations/${girlsBed.id}/vacate`, {})).id);

  console.log('\nEnding the connection');
  const secondTab = await signIn('boy on a second device', 'student01@git.edu');
  await secondTab.listen();
  await boy.must('POST', '/auth/logout', {});
  await wait(SETTLE_MS);
  check('logout closes the connection', boy.closeCode === 4401, String(boy.closeCode));
  check('another device of the same user stays connected', secondTab.ws.readyState === WebSocket.OPEN);
  check('the signed-out cookie cannot reconnect', (await connect(good)).status === 401);

  const girlId = girl.user.studentId;
  await admin.must('PATCH', `/students/${girlId}`, { isActive: false });
  await wait(SETTLE_MS);
  check('deactivating an account closes it', girl.closeCode === 4401, String(girl.closeCode));
  await admin.must('PATCH', `/students/${girlId}`, { isActive: true });

  const boyPasswordId = boy2.user.studentId;
  await admin.must('PATCH', `/students/${boyPasswordId}`, { password: `Reset@${Date.now()}` });
  await wait(SETTLE_MS);
  check('a password reset (session revoked) closes it', boy2.closeCode === 4401, String(boy2.closeCode));

  await superAdmin.must('PATCH', `/organisations/${git}`, { roleToggles: { caretaker: { male: false } } });
  await wait(SETTLE_MS);
  check('switching the role off closes it', caretakerM.closeCode === 4401, String(caretakerM.closeCode));
  check('other roles stay connected', messM.ws.readyState === WebSocket.OPEN);
  await superAdmin.must('PATCH', `/organisations/${git}`, { roleToggles: { caretaker: { male: true } } });

  const rce = otherAdmin.user.organisation.id;
  await superAdmin.must('PATCH', `/organisations/${rce}`, { isActive: false });
  await wait(SETTLE_MS);
  check('deactivating the organisation closes it', otherAdmin.closeCode === 4401 && otherBoy.closeCode === 4401);
  check('the other organisation stays connected', admin.ws.readyState === WebSocket.OPEN);
  await superAdmin.must('PATCH', `/organisations/${rce}`, { isActive: true });

  admin.ws.send('x'.repeat(5000));
  await wait(SETTLE_MS);
  check('an oversized message from a browser closes the connection', admin.closeCode === 1009, String(admin.closeCode));

  for (const client of [...everyone, secondTab]) client.ws.terminate();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
