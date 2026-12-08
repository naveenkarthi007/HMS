/**
 * API test for the mess manager and caretaker roles, hostel sides, caretaker assignments and the super admin's
 * per-side role switches (hostel managers, wardens, mess managers, caretakers).
 *
 * Run it against a SCRATCH database only: it creates users and switches roles off and on again.
 *   DB_NAME=hms_audit_test PORT=5055 node backend/src/server.js      (API on the seeded scratch DB)
 *   HMS_TEST_PASSWORD=<seed password> node scripts/test-support-roles.js [baseUrl]
 * baseUrl defaults to http://localhost:5055. Origin defaults to http://localhost:5174 (the API's CORS_ORIGIN);
 * override it with HMS_TEST_ORIGIN.
 *
 * Expects the demo seed: GIT (git.edu) and RCE (rce.edu) with every role on for both sides, HUE (hue.edu) with
 * mess managers and caretakers off. GIT caretaker@ (girls) has the first girls' hostel + floor 2 of the second;
 * caretaker.boys@ has floor 1 + room 301 of the first boys' hostel.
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

const ALL_ON = {
  boys_hostel_manager: { male: true },
  girls_hostel_manager: { female: true },
  warden: { male: true, female: true },
  mess_manager: { male: true, female: true },
  caretaker: { male: true, female: true },
};

async function main() {
  console.log(`API: ${BASE}\n`);
  const stamp = Date.now();

  const superAdmin = await signIn('super@hms.dev');
  // A previous, interrupted run may have left a switch off: start from the seed state.
  for (const o of (await superAdmin.get('/organisations?limit=100')).body.data) {
    if (o.code === 'GIT' || o.code === 'RCE') await superAdmin.patch(`/organisations/${o.id}`, { roleToggles: ALL_ON });
  }
  const orgs = (await superAdmin.get('/organisations?limit=100')).body.data;
  const git = orgs.find((o) => o.code === 'GIT');
  const hue = orgs.find((o) => o.code === 'HUE');
  check('seed: GIT has every role on for both sides', JSON.stringify(git?.roleToggles) === JSON.stringify(ALL_ON));
  check(
    'seed: HUE has mess manager and caretaker off, wardens on',
    hue && !hue.roleToggles.mess_manager.male && !hue.roleToggles.caretaker.female && hue.roleToggles.warden.female,
  );
  check('seed: GIT has two mess managers and two caretakers', git?.messManagerCount === 2 && git?.caretakerCount === 2);
  check('organisation exposes roleSides', JSON.stringify(git?.roleSides?.caretaker) === '["male","female"]');

  // ---- sign-in and session payload
  console.log('\nSign-in');
  const mess = await signIn('mess.manager@git.edu');
  check('mess manager signs in with role mess_manager', mess.user?.role === 'mess_manager');
  check('mess manager works on boys’ hostels', mess.user?.hostelGender === 'male');
  check('session lists enabled roles', mess.user?.organisation?.enabledRoles?.includes('caretaker'));
  check('session lists role sides', JSON.stringify(mess.user?.organisation?.roleSides?.warden) === '["male","female"]');
  const caretaker = await signIn('caretaker@git.edu');
  check('caretaker signs in with hostel side female', caretaker.user?.hostelGender === 'female');
  const boysCaretaker = await signIn('caretaker.boys@git.edu');

  const gitAdmin = await signIn('admin@git.edu');
  const allHostels = (await gitAdmin.get('/hostels?limit=100')).body.data;
  const boysHostels = allHostels.filter((h) => h.gender === 'male').sort((a, b) => a.id - b.id);
  const girlsHostels = allHostels.filter((h) => h.gender === 'female').sort((a, b) => a.id - b.id);

  // ---- mess manager permissions
  console.log('\nMess manager (boys)');
  const messHostels = (await mess.get('/hostels?limit=100')).body.data ?? [];
  check('sees only GIT boys’ hostels', messHostels.length === boysHostels.length && messHostels.every((h) => h.gender === 'male'));
  const month = today().slice(0, 7);
  const boyHostel = boysHostels[0].id;
  const girlHostel = girlsHostels[0].id;
  check('can read a boys’ mess menu', (await mess.get(`/mess?month=${month}&gender=male`)).status === 200);
  const put = await mess.put(`/mess/male/${today()}`, { breakfast: 'Idli', lunch: 'Rice', dinner: 'Chapati' });
  check('can set a boys’ menu day', put.status === 200, `${put.status}`);
  check('cannot read a girls’ menu', (await mess.get(`/mess?month=${month}&gender=female`)).status === 403);
  check('cannot set a girls’ menu', (await mess.put(`/mess/female/${today()}`, { lunch: 'x' })).status === 403);
  const messDash = (await mess.get('/dashboard/support')).body?.data;
  check('dashboard shows only boys’ hostels', messDash?.hostels?.length === boysHostels.length);
  const messGirls = await signIn('mess.manager.girls@git.edu');
  check(
    'girls’ mess manager sees only girls’ hostels',
    (await messGirls.get('/hostels?limit=100')).body.data.every((h) => h.gender === 'female'),
  );
  for (const [path, label] of [
    ['/rooms', 'rooms'],
    ['/students', 'students'],
    ['/complaints', 'complaints'],
    ['/mess-managers', 'staff management'],
  ]) {
    check(`cannot read ${label}`, (await mess.get(path)).status === 403);
  }

  // ---- caretaker assignments
  console.log('\nCaretaker assignments');
  const ctRooms = (await caretaker.get('/rooms?limit=200')).body.data ?? [];
  const inGirlsScope = (r) => r.hostelId === girlsHostels[0].id || (r.hostelId === girlsHostels[1].id && Number(r.floor) === 2);
  check('girls’ caretaker lists rooms', ctRooms.length > 0);
  check('every room is in her hostel or floor', ctRooms.every(inGirlsScope));
  check('sees the assigned floor of the second hostel', ctRooms.some((r) => r.hostelId === girlsHostels[1].id));
  const btRooms = (await boysCaretaker.get('/rooms?limit=200')).body.data ?? [];
  check(
    'boys’ caretaker sees floor 1 and room 301 only',
    btRooms.length === 41 && btRooms.every((r) => r.hostelId === boysHostels[0].id && (Number(r.floor) === 1 || r.roomNumber === '301')),
    `${btRooms.length}`,
  );
  const outsideRoom = (await gitAdmin.get(`/rooms?limit=1&hostelId=${girlsHostels[2].id}`)).body.data[0];
  check('cannot open a room outside the assignments', (await caretaker.get(`/rooms/${outsideRoom.id}`)).status === 404);
  check('can open an assigned room', (await caretaker.get(`/rooms/${ctRooms[0].id}`)).status === 200);
  check('cannot edit a room', (await caretaker.patch(`/rooms/${ctRooms[0].id}`, { status: 'maintenance' })).status === 403);
  const ctStudents = (await caretaker.get('/students?limit=100')).body.data ?? [];
  check('lists students of her rooms only', ctStudents.length > 0 && ctStudents.every((s) => inGirlsScope({ hostelId: s.hostelId, floor: s.floor })));
  const outsideStudent = (await gitAdmin.get(`/students?limit=1&hostelId=${girlsHostels[2].id}`)).body.data[0];
  check('cannot open a student outside the assignments', (await caretaker.get(`/students/${outsideStudent.id}`)).status === 404);
  // The seed only has complaints in boys' hostels: the boys' caretaker (floor 1 + room 301 of the first) is used here.
  const btComplaints = (await boysCaretaker.get('/complaints?limit=100')).body.data ?? [];
  check('boys’ caretaker sees complaints of the first boys’ hostel only', btComplaints.length > 0 && btComplaints.every((c) => c.hostelId === boysHostels[0].id || c.assignedTo === boysCaretaker.user.id), `${btComplaints.length}`);
  const allFirst = (await gitAdmin.get(`/complaints?limit=100&hostelId=${boysHostels[0].id}`)).body.data;
  check('…and not those of rooms on other floors', btComplaints.length < allFirst.length || allFirst.every((c) => btComplaints.some((b) => b.id === c.id)));
  const openComplaint = btComplaints.find((c) => c.status === 'open' || c.status === 'in_progress');
  if (openComplaint) {
    const upd = await boysCaretaker.patch(`/complaints/${openComplaint.id}`, { status: 'in_progress' });
    check('can update one of his complaints', upd.status === 200, `${upd.status}`);
    const assign = await gitAdmin.patch(`/complaints/${openComplaint.id}`, { assignedTo: boysCaretaker.user.id });
    check('admin can assign it to the caretaker covering the room', assign.status === 200, `${assign.status}`);
  } else {
    check('there is an open complaint to update', false);
  }
  const outsideComplaint = (await gitAdmin.get(`/complaints?limit=1&hostelId=${boysHostels[2].id}`)).body.data[0];
  if (outsideComplaint) {
    check('cannot open a complaint outside the assignments', (await boysCaretaker.get(`/complaints/${outsideComplaint.id}`)).status === 404);
    const assign = await gitAdmin.patch(`/complaints/${outsideComplaint.id}`, { assignedTo: boysCaretaker.user.id });
    check('admin cannot assign it to a caretaker who does not cover the room', assign.status === 400, `${assign.status}`);
  }
  const boysComplaint = (await gitAdmin.get(`/complaints?limit=1&hostelId=${boysHostels[0].id}`)).body.data[0];
  if (boysComplaint) {
    check(
      'admin cannot assign a boys’ complaint to the girls’ caretaker',
      (await gitAdmin.patch(`/complaints/${boysComplaint.id}`, { assignedTo: caretaker.user.id })).status === 400,
    );
  }
  const ctDash = (await caretaker.get('/dashboard/support')).body?.data;
  check('dashboard counts only her rooms', ctDash?.rooms?.total === ctRooms.length, `${ctDash?.rooms?.total} vs ${ctRooms.length}`);
  for (const [path, label] of [
    [`/mess?month=${month}&gender=female`, 'mess menu'],
    ['/allocations', 'allocations'],
    ['/caretakers', 'staff management'],
  ]) {
    check(`cannot read ${label}`, (await caretaker.get(path)).status === 403);
  }

  // ---- organisation scoping
  console.log('\nOrganisation scoping');
  const rceAdmin = await signIn('admin@rce.edu');
  const rceRoom = (await rceAdmin.get('/rooms?limit=1')).body.data[0];
  check("caretaker cannot open another organisation's room", (await caretaker.get(`/rooms/${rceRoom.id}`)).status === 404);
  const rceMenus = (await rceAdmin.get(`/mess?month=${month}&gender=male`)).body.data?.menus ?? [];
  check("another organisation's menu stays separate", !rceMenus.some((m) => m.breakfast === 'Idli' && m.lunch === 'Rice' && m.dinner === 'Chapati'));
  const gitCaretakers = await gitAdmin.get('/caretakers');
  check('GIT admin lists 2 caretakers, both sides on', gitCaretakers.body.meta?.total === 2 && gitCaretakers.body.meta?.enabledSides?.length === 2);
  check('caretakers carry an assignment summary', gitCaretakers.body.data.every((c) => c.assignmentSummary));
  check("RCE admin cannot open GIT's caretaker", (await rceAdmin.get(`/caretakers/${caretaker.user.id}`)).status === 404);
  check('side filter works', (await gitAdmin.get('/caretakers?hostelGender=male')).body.data.every((c) => c.hostelGender === 'male'));

  // ---- org admin CRUD
  console.log('\nOrg admin management');
  const noSide = await gitAdmin.post('/mess-managers', { name: 'No Side', email: `ns.${stamp}@git.edu`, password: 'Testing123' });
  check('a hostel side is required', noSide.status === 400);
  const newEmail = `mm.test.${stamp}@git.edu`;
  const created = await gitAdmin.post('/mess-managers', {
    name: 'Test Mess Manager',
    email: newEmail,
    password: 'Testing123',
    hostelGender: 'female',
    phone: '+91 90000 11111',
  });
  check('org admin creates a girls’ mess manager', created.status === 200 && created.body.data.hostelGender === 'female', `${created.status}`);
  const newId = created.body.data?.id;
  check('edit works', (await gitAdmin.patch(`/mess-managers/${newId}`, { name: 'Renamed' })).body.data?.name === 'Renamed');
  check('move to boys’ side works', (await gitAdmin.patch(`/mess-managers/${newId}`, { hostelGender: 'male' })).body.data?.hostelGender === 'male');
  check('deactivate works', (await gitAdmin.patch(`/mess-managers/${newId}`, { isActive: false })).body.data?.isActive === false);
  const csv = await fetch(`${BASE}/caretakers/export`, {
    headers: { Cookie: [...gitAdmin.cookies].map(([k, v]) => `${k}=${v}`).join('; '), Origin: ORIGIN },
  });
  const csvText = await csv.text();
  check('caretaker CSV has side and assignments', csv.status === 200 && csvText.includes('hostel_side') && csvText.includes('assignments'));
  check('delete works', (await gitAdmin.del(`/mess-managers/${newId}`)).status === 200);

  const ctCreated = await gitAdmin.post('/caretakers', {
    name: 'Test Caretaker',
    email: `ct.test.${stamp}@git.edu`,
    password: 'Testing123',
    hostelGender: 'male',
    assignments: [
      { hostelId: boysHostels[1].id, scopeType: 'floor', floor: 2 },
      { hostelId: boysHostels[2].id, scopeType: 'room', roomNumber: '101' },
      { hostelId: boysHostels[2].id, scopeType: 'room_range', roomStart: '105', roomEnd: '102' },
    ],
  });
  check('creates a caretaker with floor, room and range assignments', ctCreated.status === 200 && ctCreated.body.data.assignments?.length === 3, `${ctCreated.status}`);
  const ctId = ctCreated.body.data?.id;
  const ctClient = await signIn(`ct.test.${stamp}@git.edu`).catch(() => null);
  if (ctClient) {
    const r = (await ctClient.get('/rooms?limit=200')).body.data ?? [];
    check('new caretaker sees floor + room + range (40 + 1 + 4 rooms)', r.length === 45, `${r.length}`);
  }
  const wrongSide = await gitAdmin.patch(`/caretakers/${ctId}`, { assignments: [{ hostelId: girlHostel, scopeType: 'hostel' }] });
  check('girls’ hostel refused for a boys’ caretaker', wrongSide.status === 400);
  const badFloor = await gitAdmin.patch(`/caretakers/${ctId}`, { assignments: [{ hostelId: boyHostel, scopeType: 'floor', floor: 9 }] });
  check('a floor with no rooms is refused', badFloor.status === 400);
  const badRoom = await gitAdmin.patch(`/caretakers/${ctId}`, { assignments: [{ hostelId: boyHostel, scopeType: 'room', roomNumber: '999' }] });
  check('a room that does not exist is refused', badRoom.status === 400);
  const moveSide = await gitAdmin.patch(`/caretakers/${ctId}`, { hostelGender: 'female' });
  check('cannot change side while assigned', moveSide.status === 409);
  const replaced = await gitAdmin.patch(`/caretakers/${ctId}`, { assignments: [{ hostelId: boyHostel, scopeType: 'hostel' }] });
  check('assignments can be replaced', replaced.body.data?.assignmentSummary?.endsWith('(All)'));
  check('test caretaker deleted', (await gitAdmin.del(`/caretakers/${ctId}`)).status === 200);

  // ---- switching one side off
  console.log('\nSwitching caretakers off for GIT girls’ hostels');
  const off = await superAdmin.patch(`/organisations/${git.id}`, { roleToggles: { caretaker: { female: false } } });
  check('super admin switches the girls’ side off', off.status === 200 && off.body.data.roleToggles.caretaker.female === false && off.body.data.roleToggles.caretaker.male === true);
  check('signed-in girls’ caretaker is cut off', (await caretaker.get('/dashboard/support')).status === 401);
  const blocked = await new Client('x').login('caretaker@git.edu');
  check('girls’ caretaker cannot sign in', blocked.status === 403 && code(blocked) === 'ROLE_DISABLED');
  check('boys’ caretaker is unaffected', (await boysCaretaker.get('/dashboard/support')).status === 200);
  const createGirl = await gitAdmin.post('/caretakers', { name: 'Blocked', email: `ct.b.${stamp}@git.edu`, password: 'Testing123', hostelGender: 'female' });
  check('org admin cannot add a girls’ caretaker', createGirl.status === 403 && code(createGirl) === 'ROLE_DISABLED');
  check('list reports only the boys’ side', JSON.stringify((await gitAdmin.get('/caretakers')).body.meta?.enabledSides) === '["male"]');
  check(
    'org admin session shows the side off',
    JSON.stringify((await gitAdmin.get('/auth/me')).body.data.organisation.roleSides.caretaker) === '["male"]',
  );
  check('org admin cannot change role switches', (await gitAdmin.patch(`/organisations/${git.id}`, { roleToggles: ALL_ON })).status === 403);
  await superAdmin.patch(`/organisations/${git.id}`, { roleToggles: { caretaker: { female: true } } });
  check('girls’ caretaker can sign in again', (await new Client('x').login('caretaker@git.edu')).status === 200);

  // ---- wardens and hostel managers
  console.log('\nSwitching wardens and the girls’ hostel manager off');
  const femaleWarden = await signIn('warden.female@git.edu');
  await superAdmin.patch(`/organisations/${git.id}`, { roleToggles: { warden: { female: false }, girls_hostel_manager: { female: false } } });
  check('signed-in female warden is cut off', (await femaleWarden.get('/auth/me')).status === 401);
  check('female warden cannot sign in', code(await new Client('x').login('warden.female@git.edu')) === 'ROLE_DISABLED');
  check('male warden still signs in', (await new Client('x').login('warden.male@git.edu')).status === 200);
  const wCreate = await gitAdmin.post('/wardens', { name: 'Blocked Warden', email: `w.b.${stamp}@git.edu`, password: 'Testing123', gender: 'female' });
  check('org admin cannot add a female warden', wCreate.status === 403 && code(wCreate) === 'ROLE_DISABLED', `${wCreate.status}`);
  check('girls’ hostel manager cannot sign in', code(await new Client('x').login('girls.manager@git.edu')) === 'ROLE_DISABLED');
  const mCreate = await gitAdmin.post('/hostel-managers', { name: 'Blocked Manager', email: `m.b.${stamp}@git.edu`, password: 'Testing123', role: 'girls_hostel_manager' });
  check('org admin cannot add a girls’ hostel manager', mCreate.status === 403 && code(mCreate) === 'ROLE_DISABLED', `${mCreate.status}`);
  check('boys’ hostel manager still signs in', (await new Client('x').login('boys.manager@git.edu')).status === 200);
  await superAdmin.patch(`/organisations/${git.id}`, { roleToggles: ALL_ON });
  check('female warden signs in again', (await new Client('x').login('warden.female@git.edu')).status === 200);

  // ---- organisation with the roles off from the start
  console.log('\nOrganisation with mess managers and caretakers off (HUE)');
  const hueAdmin = await signIn('admin@hue.edu');
  const hueCreate = await hueAdmin.post('/mess-managers', { name: 'No', email: `mm.hue.${stamp}@hue.edu`, password: 'Testing123', hostelGender: 'male' });
  check('HUE admin cannot add a mess manager', hueCreate.status === 403 && code(hueCreate) === 'ROLE_DISABLED');
  const hueRoles = hueAdmin.user.organisation.enabledRoles;
  check('HUE session has wardens but no mess manager or caretaker', hueRoles.includes('warden') && !hueRoles.includes('mess_manager') && !hueRoles.includes('caretaker'));

  // ---- super admin platform view
  console.log('\nSuper admin platform view');
  superAdmin.headers['X-Organisation-Id'] = String(git.id);
  check('super admin lists GIT caretakers in platform view', (await superAdmin.get('/caretakers')).body.meta?.total === 2);
  delete superAdmin.headers['X-Organisation-Id'];

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
