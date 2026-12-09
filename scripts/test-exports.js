/**
 * API test for export permissions, the export picker (columns / ids / describe) and individual reports.
 *
 * Read-only apart from audit log entries; still, run it against the SCRATCH database:
 *   DB_NAME=hms_audit_test PORT=5055 CORS_ORIGINS=http://localhost:5174 node backend/src/server.js
 *   HMS_TEST_PASSWORD=<seed password> node scripts/test-exports.js [baseUrl]
 * Expects the demo seed (GIT with every role on for both sides).
 */
const BASE = `${(process.argv[2] || 'http://localhost:5055').replace(/\/+$/, '')}/hostel/api/v1`;
const ORIGIN = process.env.HMS_TEST_ORIGIN || 'http://localhost:5174';
const PASSWORD = process.env.HMS_TEST_PASSWORD;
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

class Client {
  constructor() {
    this.cookies = new Map();
    this.headers = {};
  }

  async req(method, url, body) {
    const res = await fetch(`${BASE}${url}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        Origin: ORIGIN,
        Cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '),
        ...this.headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const cookie of res.headers.getSetCookie?.() ?? []) {
      const [pair] = cookie.split(';');
      const idx = pair.indexOf('=');
      this.cookies.set(pair.slice(0, idx), pair.slice(idx + 1));
    }
    const type = res.headers.get('content-type') || '';
    const data = type.includes('json') ? await res.json().catch(() => null) : Buffer.from(await res.arrayBuffer());
    return {
      status: res.status,
      body: data,
      type,
      rows: Number(res.headers.get('x-row-count') ?? NaN),
    };
  }

  get(url) {
    return this.req('GET', url);
  }
}

async function signIn(email) {
  const c = new Client();
  const res = await c.req('POST', '/auth/login', { email, password: PASSWORD });
  if (res.status !== 200) throw new Error(`login ${email}: ${res.status}`);
  c.user = res.body.data.user;
  return c;
}

const STUDENT_BLOCKED = ['applications', 'attendance', 'complaints', 'leaves', 'outings', 'meetings'];
const thisMonth = new Date().toISOString().slice(0, 7);

(async () => {
  const admin = await signIn('admin@git.edu');
  const boysManager = await signIn('boys.manager@git.edu');
  const girlsManager = await signIn('girls.manager@git.edu');
  const warden = await signIn('warden.male@git.edu');
  const caretaker = await signIn('caretaker@git.edu');
  const mess = await signIn('mess.manager@git.edu');
  const superAdmin = await signIn('super@hms.dev');
  const someStudent = (await admin.get('/students?limit=1&gender=male')).body.data[0];
  const student = await signIn(someStudent.email);

  // ---- students: mess menu PDF only
  console.log('\nStudent exports');
  for (const p of STUDENT_BLOCKED) {
    for (const format of ['xlsx', 'pdf']) {
      const res = await student.get(`/${p}/export?format=${format}`);
      check(`student cannot export ${p} (${format})`, res.status === 403, `${res.status}`);
    }
  }
  const messPdf = await student.get(`/mess/export?month=${thisMonth}&format=pdf`);
  check(
    'student downloads the mess menu as PDF',
    messPdf.status === 200 && messPdf.type.includes('pdf') && messPdf.body.subarray(0, 4).toString() === '%PDF',
    `${messPdf.status} ${messPdf.type}`,
  );
  for (const format of ['xlsx', 'csv']) {
    const res = await student.get(`/mess/export?month=${thisMonth}&format=${format}`);
    check(`student cannot export the mess menu as ${format}`, res.status === 403, `${res.status}`);
  }
  const staffMess = await mess.get(`/mess/export?month=${thisMonth}&format=xlsx`);
  check('mess manager still exports the menu as Excel', staffMess.status === 200, `${staffMess.status}`);

  // ---- export picker
  console.log('\nExport picker');
  const describe = await admin.get('/students/export?describe=1');
  const cols = describe.body?.data?.columns ?? [];
  check(
    'describe lists columns and the row count',
    describe.status === 200 && cols.length > 3 && describe.body.data.rowCount > 0,
    `${describe.status} ${cols.length}`,
  );
  const twoCols = cols.slice(0, 2).map((c) => c.key);
  const ids = (await admin.get('/students?limit=3')).body.data.map((s) => s.id);
  const picked = await admin.get(`/students/export?format=csv&columns=${twoCols.join(',')}&ids=${ids.join(',')}`);
  const lines = picked.body.toString('utf8').replace(/^﻿/, '').trim().split(/\r\n/);
  check(
    'only the ticked rows are exported',
    picked.status === 200 && picked.rows === 3 && lines.length === 4,
    `${picked.rows}`,
  );
  check('only the chosen columns are exported', lines[0] === twoCols.join(','), lines[0]);
  const noCols = await admin.get('/students/export?format=xlsx&columns=nope');
  check('unknown columns only → 400', noCols.status === 400, `${noCols.status}`);
  const describeIds = await admin.get(`/rooms/export?describe=1&ids=${ids[0]},999999`);
  check('ids never widen the scope', describeIds.status === 200 && describeIds.body.data.rowCount <= 1);
  const wardenDescribe = await warden.get('/students/export?describe=1');
  check(
    'warden export stays within their students',
    wardenDescribe.status === 200 && wardenDescribe.body.data.rowCount < describe.body.data.rowCount,
    `${wardenDescribe.body?.data?.rowCount}`,
  );
  const caretakerRooms = await caretaker.get('/rooms/export?describe=1');
  check('caretaker keeps their room export', caretakerRooms.status === 200, `${caretakerRooms.status}`);

  // ---- reports access
  console.log('\nReports access');
  for (const [name, c] of [
    ['warden', warden],
    ['caretaker', caretaker],
    ['mess manager', mess],
    ['student', student],
  ]) {
    const res = await c.get('/reports/people');
    check(`${name} has no reports`, res.status === 403, `${res.status}`);
  }
  const people = await admin.get('/reports/people?limit=100');
  check('org admin lists people', people.status === 200 && people.body.meta.total > 0, `${people.status}`);
  const girlsOnly = await admin.get('/reports/people?limit=100&gender=female&role=student');
  check(
    'side filter keeps one side',
    girlsOnly.status === 200 && girlsOnly.body.data.every((p) => p.gender === 'female'),
    `${girlsOnly.status}`,
  );
  const adminRoles = new Set(
    (await admin.get('/reports/people?role=boys_hostel_manager')).body.data.map((p) => p.role),
  );
  check('org admin can report on hostel managers', adminRoles.has('boys_hostel_manager'));

  const boysPeople = await boysManager.get('/reports/people?limit=100&role=student');
  check(
    "boys' manager sees only boys",
    boysPeople.status === 200 && boysPeople.body.data.every((p) => p.gender === 'male'),
    `${boysPeople.status}`,
  );
  const managers = await boysManager.get('/reports/people?role=girls_hostel_manager');
  check(
    'manager cannot pick other managers',
    managers.status === 400 || (managers.body.data ?? []).length === 0,
    `${managers.status}`,
  );
  const girl = (await admin.get('/students?limit=1&gender=female')).body.data[0];
  const girlFromBoys = await boysManager.get(`/reports/people/${girl.userId}`);
  check("boys' manager cannot open a girl's report", girlFromBoys.status === 404, `${girlFromBoys.status}`);
  const girlFromGirls = await girlsManager.get(`/reports/people/${girl.userId}`);
  check("girls' manager opens a girl's report", girlFromGirls.status === 200, `${girlFromGirls.status}`);

  // ---- report content and export
  console.log('\nReport content');
  const rep = await admin.get(`/reports/people/${someStudent.userId}`);
  const keys = (rep.body?.data?.sections ?? []).map((s) => s.key);
  check(
    'student report has every section',
    ['profile', 'attendance_summary', 'attendance', 'allocations', 'leaves', 'outings', 'complaints', 'meetings'].every(
      (k) => keys.includes(k),
    ),
    keys.join(','),
  );
  const profile = rep.body.data.sections.find((s) => s.key === 'profile');
  const regRow = profile.rows.find((r) => r.field === 'Register no');
  check('profile shows the register number', regRow?.value === someStudent.registerNo, JSON.stringify(regRow));

  const wardenUser = (await admin.get('/reports/people?role=warden&limit=1')).body.data[0];
  const wardenRep = await admin.get(`/reports/people/${wardenUser.id}`);
  const wardenKeys = (wardenRep.body?.data?.sections ?? []).map((s) => s.key);
  check(
    'staff report has profile and meetings',
    ['profile', 'meetings', 'organised'].every((k) => wardenKeys.includes(k)),
    wardenKeys.join(','),
  );

  const pdf = await admin.get(`/reports/people/${someStudent.userId}/export?format=pdf&sections=profile,leaves`);
  check('report exports as PDF', pdf.status === 200 && pdf.body.subarray(0, 4).toString() === '%PDF', `${pdf.status}`);
  const xlsx = await admin.get(`/reports/people/${someStudent.userId}/export?format=xlsx`);
  check(
    'report exports as Excel',
    xlsx.status === 200 && xlsx.body.subarray(0, 2).toString() === 'PK',
    `${xlsx.status}`,
  );
  const csv = await admin.get(`/reports/people/${someStudent.userId}/export?format=csv`);
  check('report refuses CSV', csv.status === 400, `${csv.status}`);
  const none = await admin.get(`/reports/people/${someStudent.userId}/export?format=pdf&sections=nothing`);
  check('report with no known section → 400', none.status === 400, `${none.status}`);

  // ---- PDF layout and branding
  console.log('\nPDF layout and branding');
  const pages = (buf) => (buf.toString('latin1').match(/\/Type \/Page\b/g) || []).length;
  const mediaBox = (buf) =>
    buf
      .toString('latin1')
      .match(/\/MediaBox \[([^\]]+)\]/)?.[1]
      .trim()
      .split(/\s+/)
      .map(Number);
  const hasImage = (buf) => buf.toString('latin1').includes('/Subtype /Image');
  const fullReport = await admin.get(`/reports/people/${someStudent.userId}/export?format=pdf`);
  check(
    'full person report fits on few pages (sections flow)',
    pages(fullReport.body) <= 3,
    `${pages(fullReport.body)} pages`,
  );
  const hostelsPdf = await admin.get('/hostels/export?format=pdf');
  const [, , hw, hh] = mediaBox(hostelsPdf.body) || [];
  check('narrow table → A4', Math.round(Math.min(hw, hh)) === 595, `${hw}x${hh}`);
  const meetingsPdf = await admin.get('/meetings/export?format=pdf');
  const [, , mw, mh] = mediaBox(meetingsPdf.body) || [];
  check('wide table → A3 landscape', Math.round(mw) === 1191 && mw > mh, `${mw}x${mh}`);
  check('no logo → initials badge, no image', !hasImage(hostelsPdf.body));

  const orgId = admin.user.organisationId ?? admin.user.organisation?.id;
  const zlib = require('zlib');
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const size = 32;
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const raw = Buffer.concat(
    Array.from({ length: size }, () => Buffer.from([0, ...Array(size).fill([30, 58, 138]).flat()])),
  );
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  const before = await superAdmin.get(`/organisations/${orgId}`);
  const hadLogo = Boolean(before.body?.data?.logoVersion);
  if (hadLogo) {
    console.log('  skip logo checks: this organisation already has a logo (left untouched)');
  } else {
    const put = await superAdmin.req('PUT', `/organisations/${orgId}/logo`, {
      image: `data:image/png;base64,${png.toString('base64')}`,
    });
    check('logo upload (scratch)', put.status === 200, `${put.status}`);
    const withLogo = await admin.get('/hostels/export?format=pdf');
    check('PNG logo is embedded in the PDF', hasImage(withLogo.body));
    const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 '), Buffer.alloc(16)]);
    const putWebp = await superAdmin.req('PUT', `/organisations/${orgId}/logo`, {
      image: `data:image/webp;base64,${webp.toString('base64')}`,
    });
    check('WebP logo upload (scratch)', putWebp.status === 200, `${putWebp.status}`);
    const withWebp = await admin.get('/hostels/export?format=pdf');
    check(
      'WebP logo → badge, PDF still builds',
      withWebp.status === 200 && !hasImage(withWebp.body),
      `${withWebp.status}`,
    );
    const del = await superAdmin.req('DELETE', `/organisations/${orgId}/logo`);
    check('logo removed again', del.status === 200, `${del.status}`);
  }

  // ---- super admin
  console.log('\nSuper admin');
  const orgs = await superAdmin.get('/organisations?search=GIT');
  const git = (orgs.body.data ?? []).find((o) => o.code === 'GIT') ?? orgs.body.data?.[0];
  superAdmin.headers['X-Organisation-Id'] = String(git.id);
  const saPeople = await superAdmin.get('/reports/people?limit=1');
  check('super admin opens reports inside an organisation', saPeople.status === 200, `${saPeople.status}`);
  delete superAdmin.headers['X-Organisation-Id'];
  const audit = await superAdmin.get('/audit-logs?limit=50');
  check(
    'report exports are audited',
    (audit.body?.data ?? []).some((l) => l.action === 'report_export'),
    `${audit.status}`,
  );

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
