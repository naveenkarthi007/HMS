/**
 * Dummy data for Security and the visitor log: Security accounts, girls' smart cards and visits in every state,
 * for each organisation. It only ADDS rows (nothing is changed or deleted), so it is safe on a seeded database:
 *
 *   npm run seed:visitors
 *
 * Running it again adds nothing: existing accounts are kept, and an organisation that already has visits is
 * skipped. Photos are drawn placeholders. Times are relative to now.
 *
 *   npm run seed:visitors -- --more
 *
 * adds another batch timed around now, for housed students who have no visits yet.
 */
const zlib = require('zlib');
const bcrypt = require('bcrypt');
const env = require('../config/env');
const { encrypt } = require('../utils/fieldCrypto');
const { phoneColumns } = require('../utils/personalData');

const DEMO_PASSWORD = 'Password@123';
const HOUR = 3600 * 1000;

// ---------------------------------------------------------------- placeholder photos

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

/** A 240x300 PNG: a white head and shoulders on a coloured background. */
function portrait([r, g, b]) {
  const width = 240;
  const height = 300;
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const head = (x - 120) ** 2 + (y - 112) ** 2 <= 55 ** 2;
      const body = ((x - 120) / 88) ** 2 + ((y - 285) / 105) ** 2 <= 1;
      raw.set(head || body ? [255, 255, 255] : [r, g, b], y * (width * 3 + 1) + 1 + x * 3);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const PHOTOS = {
  student: portrait([124, 58, 237]),
  father: portrait([37, 99, 235]),
  mother: portrait([219, 39, 119]),
};

// ---------------------------------------------------------------- data

const FATHERS = ['Ramesh', 'Suresh', 'Mahesh', 'Rajan'];
const MOTHERS = ['Lakshmi', 'Meena', 'Sunita', 'Kavitha'];
const surname = (name) => name.trim().split(/\s+/).pop();

/**
 * One visit per line, in hours from now: expected arrival and departure, then check-in and check-out.
 * `gate` marks a request Security raised.
 */
const BOY_VISITS = [
  { status: 'completed', from: -288, to: -285, inAt: -287.9, outAt: -285.5 },
  { status: 'completed', from: -192, to: -188, inAt: -191.8, outAt: -188.4, gate: true },
  { status: 'completed', from: -120, to: -117, inAt: -119.9, outAt: -117.2 },
  { status: 'rejected', from: -96, to: -93, note: 'Not during exam week' },
  { status: 'cancelled', from: -72, to: -70 },
  { status: 'completed', from: -48, to: -45, inAt: -47.7, outAt: -44.8 },
  { status: 'completed', from: -6, to: -3, inAt: -5.8, outAt: -3.5 },
  { status: 'inside', from: -26, to: -2, inAt: -25.5 }, // overstaying
  { status: 'inside', from: -1, to: 3, inAt: -0.8, gate: true },
  { status: 'approved', from: 1, to: 4 },
  { status: 'pending', from: 2, to: 5 },
  { status: 'pending', from: 24, to: 27, gate: true },
];
const GIRL_VISITS = [
  { status: 'completed', from: -240, to: -236, inAt: -239.8, outAt: -236.3 },
  { status: 'completed', from: -144, to: -141, inAt: -143.9, outAt: -141.1, gate: true },
  { status: 'rejected', from: -50, to: -47, note: 'Please choose a weekend' },
  { status: 'completed', from: -24, to: -21, inAt: -23.9, outAt: -21.2 },
  { status: 'inside', from: -1.5, to: 2.5, inAt: -1.2 },
  { status: 'approved', from: 1.5, to: 4.5 },
  { status: 'pending', from: 3, to: 6 },
  { status: 'pending', from: 48, to: 51, gate: true },
];

const BOY_VISITORS = [
  ['father', 'Ravi', 'Family visit'],
  ['mother', 'Latha', 'Bringing home food'],
  ['relative', 'Karthik', 'Collecting luggage'],
  ['sibling', 'Priya', 'Weekend visit'],
  ['friend', 'Arun', 'Returning books'],
  ['guardian', 'Selvam', 'Fee payment discussion'],
];
const GIRL_PURPOSES = ['Weekend visit', 'Bringing clothes', 'Medical check-up', 'Family function'];
const ID_TYPES = ['aadhaar', 'driving_licence', 'voter_id', 'college_id'];

const housed = (knex, organisationId, gender) =>
  knex('students as s')
    .join('users as u', 'u.id', 's.user_id')
    .join('allocations as a', function join() {
      this.on('a.student_id', 's.id').andOnVal('a.status', 'active');
    })
    .join('rooms as r', 'r.id', 'a.room_id')
    .where({ 's.organisation_id': organisationId, 'u.gender': gender, 'u.is_active': 1 })
    .select('s.id', 's.user_id as userId', 'u.name', 'r.hostel_id as hostelId')
    .orderBy('s.id');

async function securityAccounts(knex, org, domain, passwordHash) {
  const ids = [];
  const accounts = [
    { email: `security@${domain}`, name: `${org.code} Security`, suffix: 1 },
    { email: `security2@${domain}`, name: `${org.code} Security (Night)`, suffix: 2 },
    { email: `security3@${domain}`, name: 'Murugan Selvam', suffix: 3 },
    { email: `security4@${domain}`, name: 'Rajesh Kumar', suffix: 4 },
    { email: `security5@${domain}`, name: 'Saroja Devi', suffix: 5 },
    { email: `security6@${domain}`, name: 'Anthony Raj', suffix: 6 },
  ];
  for (const account of accounts) {
    const row = {
      must_change_password: false,
      organisation_id: org.id,
      name: account.name,
      email: account.email,
      password_hash: passwordHash,
      role: 'security',
      gender: null,
      ...phoneColumns(`+91 91800 0${org.id}00${account.suffix}`),
      is_active: 1,
    };
    // Emails are stored as given, so this finds an earlier run's account.
    const existing = await knex('users').where({ email: row.email }).first('id', 'role');
    if (existing) {
      if (existing.role === 'security') ids.push(existing.id);
    } else {
      const [id] = await knex('users').insert(row);
      ids.push(id);
    }
  }
  return ids;
}

/** Gives a girl an issued card (herself and both parents) unless she already has a request of her own. */
async function cardFor(knex, org, student, index) {
  if (await knex('smart_card_requests').where({ student_id: student.id }).first('id')) return null;
  const [requestId] = await knex('smart_card_requests').insert({
    organisation_id: org.id,
    student_id: student.id,
    type: 'issue',
    status: 'approved',
  });
  const people = [
    ['student', student.name],
    ['father', `${FATHERS[index % FATHERS.length]} ${surname(student.name)}`],
    ['mother', `${MOTHERS[index % MOTHERS.length]} ${surname(student.name)}`],
  ];
  const card = [];
  for (const [position, [slot, name]] of people.entries()) {
    const phone = `98${String(org.id).padStart(2, '0')}${String(student.id).padStart(5, '0')}${position}`;
    const photo = PHOTOS[slot];
    const [id] = await knex('smart_card_people').insert({
      organisation_id: org.id,
      request_id: requestId,
      student_id: student.id,
      slot,
      full_name: name,
      phone: encrypt(phone),
      mime_type: 'image/png',
      file_size: photo.length,
      photo,
    });
    card.push({ id, slot, name, phone });
  }
  return { ...student, visitors: card.filter((p) => p.slot !== 'student') };
}

function visitRow({ org, student, visitor, visit, purpose, wardenId, guardId, index, now }) {
  const at = (hours) =>
    hours === undefined ? null : new Date(now + hours * HOUR).toISOString().slice(0, 19).replace('T', ' ');
  const reviewed = !['pending', 'cancelled'].includes(visit.status);
  const entered = visit.inAt !== undefined;
  const girl = Boolean(visitor.id);
  return {
    organisation_id: org.id,
    student_id: student.id,
    hostel_id: student.hostelId,
    person_id: visitor.id ?? null,
    visitor_name: visitor.name,
    visitor_phone: encrypt(visitor.phone),
    relation: visitor.slot,
    purpose,
    expected_arrival: at(visit.from),
    expected_departure: at(visit.to),
    status: visit.status,
    created_via: visit.gate ? 'security' : 'student',
    created_by: visit.gate ? guardId : student.userId,
    reviewed_by: reviewed ? wardenId : null,
    reviewed_at: reviewed ? at(Math.min(visit.from - 12, -0.5)) : null,
    review_note: visit.note ?? null,
    id_type: entered && !girl ? ID_TYPES[index % ID_TYPES.length] : null,
    id_last4: entered && !girl ? String(1000 + ((index * 937) % 9000)) : null,
    face_verified: entered && girl,
    checked_in_at: at(visit.inAt),
    checked_in_by: entered ? guardId : null,
    checked_out_at: at(visit.outAt),
    checked_out_by: visit.outAt === undefined ? null : guardId,
    created_at: at(Math.min(visit.from - 24, -1)),
  };
}

async function forOrganisation(knex, org, passwordHash, now, more) {
  const admin = await knex('users').where({ organisation_id: org.id, role: 'org_admin' }).orderBy('id').first('email');
  if (!admin) return `${org.code}: no org admin, skipped`;
  const domain = admin.email.split('@')[1];
  const guards = await securityAccounts(knex, org, domain, passwordHash);
  if (!guards.length) return `${org.code}: could not create a Security account, skipped`;
  const visited = await knex('visitor_requests').where({ organisation_id: org.id }).pluck('student_id');
  if (visited.length && !more) {
    return `${org.code}: ${guards.length} Security accounts; it already has visits, none added`;
  }

  const wardens = {};
  for (const gender of ['male', 'female']) {
    const warden = await knex('users').where({ organisation_id: org.id, role: 'warden', gender }).first('id');
    wardens[gender] = warden?.id ?? null;
  }

  const fresh = async (gender) => (await housed(knex, org.id, gender)).filter((s) => !visited.includes(s.id));
  const boys = (await fresh('male')).slice(0, 6);
  const girls = [];
  for (const student of await fresh('female')) {
    if (girls.length === 4) break;
    const withCard = await cardFor(knex, org, student, girls.length);
    if (withCard) girls.push(withCard);
  }

  const rows = [];
  if (boys.length) {
    BOY_VISITS.forEach((visit, i) => {
      const student = boys[i % boys.length];
      const [slot, first, purpose] = BOY_VISITORS[i % BOY_VISITORS.length];
      const visitor = {
        slot,
        name: `${first} ${surname(student.name)}`,
        phone: `97${String(org.id).padStart(2, '0')}0000${String(i).padStart(2, '0')}`,
      };
      rows.push(
        visitRow({
          org,
          student,
          visitor,
          visit,
          purpose,
          wardenId: wardens.male,
          guardId: guards[i % guards.length],
          index: i,
          now,
        }),
      );
    });
  }
  if (girls.length) {
    GIRL_VISITS.forEach((visit, i) => {
      const student = girls[i % girls.length];
      const visitor = student.visitors[i % student.visitors.length];
      const purpose = GIRL_PURPOSES[i % GIRL_PURPOSES.length];
      rows.push(
        visitRow({
          org,
          student,
          visitor,
          visit,
          purpose,
          wardenId: wardens.female,
          guardId: guards[i % guards.length],
          index: i,
          now,
        }),
      );
    });
  }
  if (rows.length) await knex('visitor_requests').insert(rows);
  return `${org.code}: ${guards.length} Security accounts (security@${domain} to security${guards.length}@${domain}), ${girls.length} smart cards, ${rows.length} visits`;
}

async function addVisitorDemo(knex, { more = false } = {}) {
  if (env.NODE_ENV === 'production') throw new Error('Dummy data must not be added to a production database');
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, env.BCRYPT_ROUNDS);
  const now = Date.now();
  const lines = [];
  for (const org of await knex('organisations').select('id', 'code').orderBy('id')) {
    lines.push(await knex.transaction((trx) => forOrganisation(trx, org, passwordHash, now, more)));
  }
  return lines;
}

module.exports = { addVisitorDemo };

if (require.main === module) {
  const knex = require('knex')(require('../../knexfile')[env.NODE_ENV]);
  addVisitorDemo(knex, { more: process.argv.includes('--more') })
    .then((lines) => lines.forEach((line) => console.log(`[demo] ${line}`)))
    .catch((err) => {
      console.error(err.message);
      process.exitCode = 1;
    })
    .finally(() => knex.destroy());
}
