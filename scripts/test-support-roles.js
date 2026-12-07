/**
 * API test for the optional staff roles (mess manager, caretaker) and their per-organisation switches.
 *
 * Run it against a SCRATCH database only: it creates users and switches roles off and on again.
 *   DB_NAME=hms_audit_test PORT=5055 node backend/src/server.js      (API on the seeded scratch DB)
 *   HMS_TEST_PASSWORD=<seed password> node scripts/test-support-roles.js [baseUrl]
 * baseUrl defaults to http://localhost:5055. Origin defaults to http://localhost:5174 (the API's CORS_ORIGIN);
 * override it with HMS_TEST_ORIGIN.
 *
 * Expects the demo seed: GIT (git.edu) and RCE (rce.edu) with both roles enabled, HUE (hue.edu) with both off.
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

/** A signed-in API client that keeps its own cookies. */
class Client {
  constructor(label) {
    this.label = label;
    this.cookies = new Map();
    this.headers = {};
  }

  async request(method, path, body) {
    const res = await fetch(`${BASE}${path}`, {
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
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = { raw: text.slice(0, 200) };
    }
    return { status: res.status, body: json };
  }

  get(path) {
    return this.request('GET', path);
  }
  post(path, body) {
    return this.request('POST', path, body);
  }
  patch(path, body) {
    return this.request('PATCH', path, body);
  }
  put(path, body) {
    return this.request('PUT', path, body);
  }
  del(path) {
    return this.request('DELETE', path);
  }

  async login(email, password = PASSWORD) {
    const res = await this.post('/auth/login', { email, password });
    this.user = res.body?.data?.user;
    return res;
  }
}

async function signIn(email) {
  const client = new Client(email);
  const res = await client.login(email);
  if (res.status !== 200) throw new Error(`Sign-in failed for ${email}: ${res.status} ${JSON.stringify(res.body)}`);
  return client;
}

const code = (res) => res.body?.error?.code ?? res.body?.code;
const today = () => new Date().toISOString().slice(0, 10);

async function main() {
  console.log(`API: ${BASE}\n`);
  const stamp = Date.now();

  const superAdmin = await signIn('super@hms.dev');
  // A previous, interrupted run may have left a role switched off: start from the seed state.
  for (const o of (await superAdmin.get('/organisations?limit=100')).body.data) {
    if (o.code === 'GIT' || o.code === 'RCE') {
      await superAdmin.patch(`/organisations/${o.id}`, { messManagerEnabled: true, caretakerEnabled: true });
    }
  }
  const orgs = (await superAdmin.get('/organisations?limit=100')).body.data;
  const git = orgs.find((o) => o.code === 'GIT');
  const rce = orgs.find((o) => o.code === 'RCE');
  const hue = orgs.find((o) => o.code === 'HUE');
  check('seed: GIT has both roles enabled', git?.messManagerEnabled && git?.caretakerEnabled);
  check('seed: HUE has both roles disabled', hue && !hue.messManagerEnabled && !hue.caretakerEnabled);
  check('seed: GIT has one mess manager and one caretaker', git?.messManagerCount === 1 && git?.caretakerCount === 1);

  // ---- sign-in and session payload
  console.log('\nSign-in');
  const mess = await signIn('mess.manager@git.edu');
  check('mess manager signs in with role mess_manager', mess.user?.role === 'mess_manager');
  check('mess manager belongs to GIT', mess.user?.organisation?.id === git.id);
  check(
    'session lists enabled roles',
    JSON.stringify(mess.user?.organisation?.enabledRoles) === JSON.stringify(['mess_manager', 'caretaker']),
  );
  const caretaker = await signIn('caretaker@git.edu');
  check('caretaker signs in with role caretaker', caretaker.user?.role === 'caretaker');

  // ---- mess manager permissions
  console.log('\nMess manager permissions');
  const messHostels = (await mess.get('/hostels?limit=100')).body.data ?? [];
  check('can list hostels of the organisation', messHostels.length > 0);
  check('sees only GIT hostels', messHostels.every((h) => h.organisationId === git.id));
  const hostelId = messHostels[0]?.id;
  const month = today().slice(0, 7);
  check('can read the mess menu', (await mess.get(`/mess?month=${month}&hostelId=${hostelId}`)).status === 200);
  const put = await mess.put(`/mess/${hostelId}/${today()}`, { breakfast: 'Idli', lunch: 'Rice', dinner: 'Chapati' });
  check('can set a day of the mess menu', put.status === 200, `${put.status}`);
  check('dashboard /support works', (await mess.get('/dashboard/support')).body?.data?.hostels?.length > 0);
  for (const [path, label] of [
    ['/rooms', 'rooms'],
    ['/students', 'students'],
    ['/complaints', 'complaints'],
    ['/allocations', 'allocations'],
    ['/dashboard/summary', 'admin dashboard'],
    ['/mess-managers', 'staff management'],
  ]) {
    check(`cannot read ${label}`, (await mess.get(path)).status === 403);
  }
  check('cannot create a hostel', (await mess.post('/hostels', { name: 'X', code: 'X1', gender: 'male' })).status === 403);

  // ---- caretaker permissions
  console.log('\nCaretaker permissions');
  const rooms = await caretaker.get('/rooms?limit=5');
  check('can list rooms', rooms.status === 200 && rooms.body.data.length > 0);
  const roomId = rooms.body.data?.[0]?.id;
  check('can open a room', (await caretaker.get(`/rooms/${roomId}`)).status === 200);
  check('cannot edit a room', (await caretaker.patch(`/rooms/${roomId}`, { status: 'maintenance' })).status === 403);
  check('cannot delete a room', (await caretaker.del(`/rooms/${roomId}`)).status === 403);
  const students = await caretaker.get('/students?limit=5');
  check('can list students', students.status === 200 && students.body.data.length > 0);
  const studentId = students.body.data?.[0]?.id;
  check('can open a student', (await caretaker.get(`/students/${studentId}`)).status === 200);
  check('cannot edit a student', (await caretaker.patch(`/students/${studentId}`, { department: 'X' })).status === 403);
  const complaints = await caretaker.get('/complaints?limit=5&status=open');
  check('can list complaints', complaints.status === 200);
  const complaint = complaints.body.data?.[0];
  if (complaint) {
    const upd = await caretaker.patch(`/complaints/${complaint.id}`, { status: 'in_progress' });
    check('can update a complaint (taken by the caretaker)', upd.status === 200 && upd.body.data.assignedTo === caretaker.user.id);
  } else {
    check('there is an open complaint to update', false);
  }
  check('dashboard /support works', (await caretaker.get('/dashboard/support')).body?.data?.rooms?.total > 0);
  for (const [path, label] of [
    [`/mess?month=${month}&hostelId=${hostelId}`, 'mess menu'],
    ['/allocations', 'allocations'],
    ['/leaves', 'leaves'],
    ['/attendance', 'attendance'],
    ['/caretakers', 'staff management'],
  ]) {
    check(`cannot read ${label}`, (await caretaker.get(path)).status === 403);
  }

  // ---- organisation scoping
  console.log('\nOrganisation scoping');
  const rceAdmin = await signIn('admin@rce.edu');
  const rceRoom = (await rceAdmin.get('/rooms?limit=1')).body.data[0];
  const rceStudent = (await rceAdmin.get('/students?limit=1')).body.data[0];
  const rceComplaint = (await rceAdmin.get('/complaints?limit=1')).body.data[0];
  check("caretaker cannot open another organisation's room", (await caretaker.get(`/rooms/${rceRoom.id}`)).status === 404);
  check(
    "caretaker cannot open another organisation's student",
    (await caretaker.get(`/students/${rceStudent.id}`)).status === 404,
  );
  check(
    "caretaker cannot open another organisation's complaint",
    (await caretaker.get(`/complaints/${rceComplaint.id}`)).status === 404,
  );
  check(
    "mess manager cannot edit another organisation's menu",
    (await mess.put(`/mess/${rceRoom.hostelId}/${today()}`, { lunch: 'x' })).status === 404,
  );
  const gitAdmin = await signIn('admin@git.edu');
  const gitCaretakers = await gitAdmin.get('/caretakers');
  check('GIT admin lists 1 caretaker, role enabled', gitCaretakers.body.meta?.total === 1 && gitCaretakers.body.meta?.roleEnabled === true);
  const gitCaretakerId = gitCaretakers.body.data[0].id;
  check("RCE admin cannot open GIT's caretaker", (await rceAdmin.get(`/caretakers/${gitCaretakerId}`)).status === 404);
  check(
    "RCE admin cannot deactivate GIT's caretaker",
    (await rceAdmin.patch(`/caretakers/${gitCaretakerId}`, { isActive: false })).status === 404,
  );
  check('RCE list does not contain GIT staff', !(await rceAdmin.get('/caretakers')).body.data.some((c) => c.id === gitCaretakerId));
  check('hostel manager cannot manage caretakers', (await (await signIn('boys.manager@git.edu')).get('/caretakers')).status === 403);

  // ---- org admin CRUD
  console.log('\nOrg admin management');
  const newEmail = `mm.test.${stamp}@git.edu`;
  const created = await gitAdmin.post('/mess-managers', {
    name: 'Test Mess Manager',
    email: newEmail,
    password: 'Testing123',
    phone: '+91 90000 11111',
  });
  check('org admin creates a mess manager', created.status === 200 && created.body.data.role === 'mess_manager');
  const newId = created.body.data?.id;
  check(
    'filters and search find the new mess manager',
    (await gitAdmin.get(`/mess-managers?search=${encodeURIComponent('Test Mess')}&status=active`)).body.data.some(
      (m) => m.id === newId,
    ),
  );
  check('edit works', (await gitAdmin.patch(`/mess-managers/${newId}`, { name: 'Renamed Mess Manager' })).body.data?.name === 'Renamed Mess Manager');
  check('deactivate works', (await gitAdmin.patch(`/mess-managers/${newId}`, { isActive: false })).body.data?.isActive === false);
  const deactivatedLogin = await new Client('x').login(newEmail, 'Testing123');
  check('deactivated mess manager cannot sign in', deactivatedLogin.status === 403 && code(deactivatedLogin) === 'ACCOUNT_DISABLED');
  const csv = await fetch(`${BASE}/mess-managers/export`, {
    headers: { Cookie: [...gitAdmin.cookies].map(([k, v]) => `${k}=${v}`).join('; '), Origin: ORIGIN },
  });
  check('CSV export works', csv.status === 200 && (await csv.text()).startsWith('name,email'));
  check('delete works', (await gitAdmin.del(`/mess-managers/${newId}`)).status === 200);
  check('invalid body is rejected', (await gitAdmin.post('/caretakers', { name: 'A' })).status === 400);

  // ---- disabling a role
  console.log('\nDisabling the caretaker role for GIT');
  const off = await superAdmin.patch(`/organisations/${git.id}`, { caretakerEnabled: false });
  check('super admin disables the role', off.status === 200 && off.body.data.caretakerEnabled === false);
  const cut = await caretaker.get('/dashboard/support');
  check('signed-in caretaker is cut off at once', cut.status === 401, `${cut.status}`);
  const blocked = await new Client('x').login('caretaker@git.edu');
  check('caretaker cannot sign in', blocked.status === 403 && code(blocked) === 'ROLE_DISABLED', `${blocked.status} ${code(blocked)}`);
  const createBlocked = await gitAdmin.post('/caretakers', {
    name: 'Blocked Caretaker',
    email: `ct.blocked.${stamp}@git.edu`,
    password: 'Testing123',
  });
  check('org admin cannot add a caretaker', createBlocked.status === 403 && code(createBlocked) === 'ROLE_DISABLED');
  check('list reports roleEnabled=false', (await gitAdmin.get('/caretakers')).body.meta?.roleEnabled === false);
  check('org admin session no longer lists caretaker', !(await gitAdmin.get('/auth/me')).body.data.organisation.enabledRoles.includes('caretaker'));
  check('mess manager is unaffected', (await mess.get('/dashboard/support')).status === 200);
  check('org admin cannot change role switches', (await gitAdmin.patch(`/organisations/${git.id}`, { caretakerEnabled: true })).status === 403);

  const on = await superAdmin.patch(`/organisations/${git.id}`, { caretakerEnabled: true });
  check('super admin re-enables the role', on.body.data?.caretakerEnabled === true);
  const again = await new Client('x').login('caretaker@git.edu');
  check('caretaker can sign in again', again.status === 200);

  // ---- organisation with the roles off from the start
  console.log('\nOrganisation with roles disabled (HUE)');
  const hueAdmin = await signIn('admin@hue.edu');
  const hueCreate = await hueAdmin.post('/mess-managers', {
    name: 'No Mess Manager',
    email: `mm.hue.${stamp}@hue.edu`,
    password: 'Testing123',
  });
  check('HUE admin cannot add a mess manager', hueCreate.status === 403 && code(hueCreate) === 'ROLE_DISABLED');
  check('HUE session lists no optional roles', hueAdmin.user.organisation.enabledRoles.length === 0);

  // ---- super admin platform view
  console.log('\nSuper admin platform view');
  superAdmin.headers['X-Organisation-Id'] = String(git.id);
  check('super admin lists GIT caretakers in platform view', (await superAdmin.get('/caretakers')).body.meta?.total === 1);
  delete superAdmin.headers['X-Organisation-Id'];
  check('super admin needs an organisation for staff pages', (await superAdmin.get('/caretakers')).status === 400);

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
