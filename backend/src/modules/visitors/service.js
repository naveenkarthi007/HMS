/**
 * Visitor requests and the visitor log.
 *
 * A student raises a request (or Security raises it for them at the gate), the warden approves or rejects it,
 * and Security checks the visitor in and out. Girls' visitors must be a person on the approved smart card;
 * Security matches the face with the card photo. Boys' visitors are checked by ID (type and last 4 only).
 */
const { pool, withTransaction } = require('../../config/db');
const AppError = require('../../utils/AppError');
const { getPagination, likeParam, Where } = require('../../utils/pagination');
const { encrypt, safeDecrypt } = require('../../utils/fieldCrypto');
const { roleSidesOf } = require('../../utils/roleSwitches');
const { logAudit } = require('../audit/service');
const { studentActiveRoomScope } = require('../hostels/service');
const { currentPeople } = require('../smart-cards/service');

/** Security may let an approved visitor in this long before the expected time. */
const EARLY_CHECK_IN_MS = 2 * 60 * 60 * 1000;
const OPEN_STATUSES = ['pending', 'approved', 'inside'];

const EXPIRED = `(v.status IN ('pending', 'approved') AND v.expected_departure < UTC_TIMESTAMP())`;
const OVERDUE = `(v.status = 'inside' AND v.expected_departure < UTC_TIMESTAMP())`;

const FROM = `
    FROM visitor_requests v
    JOIN students s ON s.id = v.student_id
    JOIN users u ON u.id = s.user_id
    JOIN hostels h ON h.id = v.hostel_id
    LEFT JOIN users rv ON rv.id = v.reviewed_by
    LEFT JOIN users ib ON ib.id = v.checked_in_by
    LEFT JOIN users ob ON ob.id = v.checked_out_by`;

const SELECT = `
  SELECT v.id, v.visitor_name AS visitorName, v.visitor_phone AS visitorPhone, v.relation, v.purpose,
         v.expected_arrival AS expectedArrival, v.expected_departure AS expectedDeparture, v.status,
         v.created_via AS createdVia, v.review_note AS reviewNote, v.reviewed_at AS reviewedAt,
         rv.name AS reviewedByName, v.id_type AS idType, v.id_last4 AS idLast4, v.face_verified AS faceVerified,
         v.checked_in_at AS checkedInAt, ib.name AS checkedInByName,
         v.checked_out_at AS checkedOutAt, ob.name AS checkedOutByName, v.created_at AS createdAt,
         ${EXPIRED} AS isExpired, ${OVERDUE} AS isOverdue,
         s.id AS studentId, u.name AS studentName, s.register_no AS registerNo, u.gender,
         h.id AS hostelId, h.name AS hostelName,
         (SELECT r.room_number FROM allocations a JOIN rooms r ON r.id = a.room_id
           WHERE a.student_id = s.id AND a.status = 'active' LIMIT 1) AS roomNumber
  ${FROM}`;

const toSql = (date) => date.toISOString().slice(0, 19).replace('T', ' ');
const parseSql = (value) => new Date(value);

const normalise = (row) => ({
  ...row,
  visitorPhone: safeDecrypt(row.visitorPhone),
  faceVerified: Boolean(row.faceVerified),
  isExpired: Boolean(row.isExpired),
  isOverdue: Boolean(row.isOverdue),
});

function scopeWhere(user) {
  const where = new Where();
  if (user.role === 'student')
    return where.add('s.user_id = ? AND v.organisation_id = ?', user.id, user.organisationId);
  where.add('v.organisation_id = ?', user.organisationId);
  if (user.role === 'security') return where;
  const scope = studentActiveRoomScope(user);
  return where.add(scope.sql, ...scope.params);
}

/** Who may approve: the warden; managers and the org admin only where wardens are switched off for that side. */
async function reviewableSides(user) {
  if (user.role === 'warden') return [user.gender];
  if (!['org_admin', 'boys_hostel_manager', 'girls_hostel_manager'].includes(user.role)) return [];
  const sides = await roleSidesOf(user.organisationId);
  const own = { boys_hostel_manager: ['male'], girls_hostel_manager: ['female'], org_admin: ['male', 'female'] };
  return own[user.role].filter((side) => !sides.warden.includes(side));
}

async function list(user, query) {
  const pagination = getPagination(query);
  const where = scopeWhere(user);
  if (query.search) {
    const like = likeParam(query.search);
    where.add('(u.name LIKE ? OR s.register_no LIKE ? OR v.visitor_name LIKE ?)', like, like, like);
  }
  where.addIf(query.gender, 'u.gender = ?', query.gender);
  where.addIf(query.hostelId, 'v.hostel_id = ?', query.hostelId);
  if (query.status === 'overdue') where.add(OVERDUE);
  else if (query.status === 'expired') where.add(EXPIRED);
  else if (query.status === 'pending' || query.status === 'approved') {
    where.add(`v.status = ? AND NOT ${EXPIRED}`, query.status);
  } else where.addIf(query.status, 'v.status = ?', query.status);
  if (query.from || query.to) {
    const parts = [];
    const params = [];
    if (query.from) {
      parts.push('v.expected_arrival >= ?');
      params.push(query.from);
    }
    if (query.to) {
      parts.push('v.expected_arrival < ?');
      params.push(query.to);
    }
    // The gate's "today" list also keeps anyone still inside from an earlier day.
    const range = parts.join(' AND ');
    where.add(query.includeInside ? `((${range}) OR v.status = 'inside')` : `(${range})`, ...params);
  }

  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total ${FROM} ${where.toSql()}`, where.params);
  const [rows] = await pool.query(
    `${SELECT} ${where.toSql()}
      ORDER BY FIELD(v.status, 'inside', 'pending', 'approved') = 0, FIELD(v.status, 'inside', 'pending', 'approved'),
               v.expected_arrival DESC, v.id DESC
      LIMIT ? OFFSET ?`,
    [...where.params, pagination.limit, pagination.offset],
  );
  const sides = await reviewableSides(user);
  return {
    rows: rows.map(normalise).map((r) => ({
      ...r,
      canReview: r.status === 'pending' && sides.includes(r.gender),
    })),
    total,
    pagination,
  };
}

async function getById(user, id, conn = pool) {
  const where = scopeWhere(user).add('v.id = ?', id);
  const [rows] = await conn.query(`${SELECT} ${where.toSql()}`, where.params);
  if (!rows[0]) throw AppError.notFound('Visitor request not found');
  return normalise(rows[0]);
}

const audit = (user, action, id, conn, meta) =>
  logAudit(
    { organisationId: user.organisationId, userId: user.id, action, entity: 'visitor_requests', entityId: id, meta },
    conn,
  );

const fieldError = (field, message) => AppError.badRequest(message, { [field]: message });

/** Which of these records the user may see (same scope as the list); used by live updates. */
async function visibleIds(user, ids) {
  const where = scopeWhere(user).add('v.id IN (?)', ids);
  const [rows] = await pool.query(`SELECT v.id ${FROM} ${where.toSql()}`, where.params);
  return rows.map((r) => r.id);
}

async function create(user, body) {
  const now = Date.now();
  // A few minutes of slack for "arriving now".
  if (parseSql(`${body.expectedArrival}Z`).getTime() < now - 15 * 60 * 1000) {
    throw fieldError('expectedArrival', 'Choose a time from now on');
  }
  if (parseSql(`${body.expectedArrival}Z`).getTime() > now + 30 * 86400 * 1000) {
    throw fieldError('expectedArrival', 'A visit can be requested up to 30 days ahead');
  }
  const bySecurity = user.role === 'security';
  if (bySecurity && !body.studentId) throw fieldError('studentId', 'Choose the student being visited');

  const id = await withTransaction(async (conn) => {
    // The student row is locked so two requests sent at once cannot both pass the overlap check.
    const [locked] = await conn.query(
      `SELECT s.id, u.gender FROM students s JOIN users u ON u.id = s.user_id
        WHERE ${bySecurity ? 's.id = ?' : 's.user_id = ?'} AND s.organisation_id = ? FOR UPDATE`,
      [bySecurity ? body.studentId : user.id, user.organisationId],
    );
    const student = locked[0];
    if (!student) throw AppError.notFound('Student not found');
    const [rooms] = await conn.query(
      `SELECT r.hostel_id FROM allocations a JOIN rooms r ON r.id = a.room_id
        WHERE a.student_id = ? AND a.status = 'active'`,
      [student.id],
    );
    if (!rooms[0]) throw new AppError(409, 'NO_ACTIVE_ALLOCATION', 'A hostel room is needed to receive visitors');

    let visitor = { name: body.visitorName, phone: body.visitorPhone, relation: body.relation, personId: null };
    if (student.gender === 'female') {
      const people = (await currentPeople(student.id, conn)).filter((p) => p.slot !== 'student');
      if (!people.length) {
        throw new AppError(409, 'NO_SMART_CARD', 'An approved smart card is needed before a visitor can be requested');
      }
      const person = people.find((p) => p.id === body.personId);
      if (!person) throw fieldError('personId', 'Choose a person on the smart card');
      visitor = { name: person.name, phone: person.phone, relation: person.slot, personId: person.id };
    } else {
      if (!visitor.name) throw fieldError('visitorName', 'Enter the visitor’s name');
      if (!visitor.phone) throw fieldError('visitorPhone', 'Enter the visitor’s phone number');
      if (!visitor.relation) throw fieldError('relation', 'Choose the relation');
    }

    const [overlaps] = await conn.query(
      `SELECT id FROM visitor_requests v
        WHERE student_id = ? AND visitor_name = ? AND status IN (?) AND NOT ${EXPIRED}
          AND expected_arrival < ? AND expected_departure > ?
        LIMIT 1`,
      [student.id, visitor.name, OPEN_STATUSES, body.expectedDeparture, body.expectedArrival],
    );
    if (overlaps.length) throw AppError.conflict('There is already a request for this visitor at this time');

    const [result] = await conn.query(
      `INSERT INTO visitor_requests
         (organisation_id, student_id, hostel_id, person_id, visitor_name, visitor_phone, relation, purpose,
          expected_arrival, expected_departure, created_via, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        user.organisationId,
        student.id,
        rooms[0].hostel_id,
        visitor.personId,
        visitor.name,
        encrypt(visitor.phone),
        visitor.relation,
        body.purpose,
        body.expectedArrival,
        body.expectedDeparture,
        bySecurity ? 'security' : 'student',
        user.id,
      ],
    );
    await audit(user, 'create', result.insertId, conn);
    return result.insertId;
  });
  return getById(user, id);
}

/**
 * Locks the request, lets `check` refuse it, then applies the change. Concurrent calls see the new status.
 */
async function transition(user, id, action, from, setSql, params, check, meta) {
  await withTransaction(async (conn) => {
    // The lock comes first: a plain read before it would pin an old snapshot, and two guards could both pass.
    await conn.query('SELECT id FROM visitor_requests WHERE id = ? FOR UPDATE', [id]);
    const row = await getById(user, id, conn);
    if (!from.includes(row.status)) throw AppError.conflict(`This visit is ${row.status}; it cannot be changed`);
    if (check) await check(row, conn);
    await conn.query(`UPDATE visitor_requests SET ${setSql} WHERE id = ?`, [...params, id]);
    await audit(user, action, id, conn, meta);
  });
  return getById(user, id);
}

async function review(user, id, { decision, note }) {
  const sides = await reviewableSides(user);
  return transition(
    user,
    id,
    `visitor_${decision}`,
    ['pending'],
    'status = ?, review_note = ?, reviewed_by = ?, reviewed_at = UTC_TIMESTAMP()',
    [decision, note ?? null, user.id],
    (row) => {
      if (!sides.includes(row.gender)) throw AppError.forbidden('The warden approves visitor requests');
      if (decision === 'approved' && row.isExpired) throw AppError.conflict('The time of this visit has passed');
    },
  );
}

const cancel = (user, id) =>
  transition(user, id, 'visitor_cancelled', ['pending', 'approved'], "status = 'cancelled'", []);

async function checkIn(user, id, body) {
  const current = await getById(user, id);
  const girl = current.gender === 'female';
  if (girl && !body.faceVerified) {
    throw fieldError('faceVerified', 'Compare the visitor with the smart card photo first');
  }
  if (!girl && (!body.idType || !body.idLast4)) {
    throw fieldError(body.idType ? 'idLast4' : 'idType', 'Check the visitor’s ID first');
  }
  return transition(
    user,
    id,
    'visitor_check_in',
    ['approved'],
    "status = 'inside', id_type = ?, id_last4 = ?, face_verified = ?, checked_in_at = ?, checked_in_by = ?",
    [girl ? null : body.idType, girl ? null : body.idLast4.toUpperCase(), girl, toSql(new Date()), user.id],
    async (row, conn) => {
      if (row.isExpired) throw AppError.conflict('The time of this visit has passed');
      if (new Date(row.expectedArrival).getTime() - Date.now() > EARLY_CHECK_IN_MS) {
        throw AppError.conflict('It is too early for this visit');
      }
      if (girl) {
        const people = await currentPeople(row.studentId, conn);
        if (!people.some((p) => p.slot === row.relation && p.name === row.visitorName)) {
          throw AppError.conflict('This person is no longer on the smart card');
        }
      }
    },
  );
}

const checkOut = (user, id) =>
  transition(
    user,
    id,
    'visitor_check_out',
    ['inside'],
    "status = 'completed', checked_out_at = ?, checked_out_by = ?",
    [toSql(new Date()), user.id],
  );

/** Security's search for the student a visitor has come to see, with who may visit a girl. */
async function searchStudents(user, search) {
  const like = likeParam(search);
  const [rows] = await pool.query(
    `SELECT s.id, u.name, s.register_no AS registerNo, u.gender, h.name AS hostelName, r.room_number AS roomNumber
       FROM students s
       JOIN users u ON u.id = s.user_id
       JOIN allocations a ON a.student_id = s.id AND a.status = 'active'
       JOIN rooms r ON r.id = a.room_id
       JOIN hostels h ON h.id = r.hostel_id
      WHERE s.organisation_id = ? AND (u.name LIKE ? OR s.register_no LIKE ?)
      ORDER BY u.name LIMIT 8`,
    [user.organisationId, like, like],
  );
  return Promise.all(
    rows.map(async (row) => {
      if (row.gender !== 'female') return row;
      const people = await currentPeople(row.id);
      return { ...row, people: people.filter((p) => p.slot !== 'student') };
    }),
  );
}

module.exports = { list, getById, visibleIds, create, review, cancel, checkIn, checkOut, searchStudents };
