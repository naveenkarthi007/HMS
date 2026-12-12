/**
 * Girls' smart ID card.
 *
 * The student submits photos, names and contact numbers (herself, father, mother, guardian). The first card is
 * issued at once, with no approval. Changing anything later needs her warden and then the girls' hostel
 * manager to approve; until both have, the card keeps showing what it showed.
 * The card is never stored as a row: it is, for each person, the latest approved entry.
 */
const { pool, withTransaction } = require('../../config/db');
const AppError = require('../../utils/AppError');
const { getPagination, likeParam, Where } = require('../../utils/pagination');
const { encrypt, safeDecrypt } = require('../../utils/fieldCrypto');
const { roleSidesOf } = require('../../utils/roleSwitches');
const { logAudit } = require('../audit/service');
const { studentActiveRoomScope } = require('../hostels/service');

const SLOTS = ['student', 'father', 'mother', 'guardian'];
const OPEN_STATUSES = ['pending_warden', 'pending_manager'];

/** The signed-in student, who must be a girl with a hostel room. */
async function studentOf(user, conn = pool, { lock = false } = {}) {
  const [rows] = await conn.query(
    `SELECT s.id, s.register_no AS registerNo, u.name, u.gender, u.phone, h.name AS hostelName, r.room_number AS roomNumber
       FROM students s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN allocations a ON a.student_id = s.id AND a.status = 'active'
       LEFT JOIN rooms r ON r.id = a.room_id
       LEFT JOIN hostels h ON h.id = r.hostel_id
      WHERE s.user_id = ? AND s.organisation_id = ?
      ${lock ? 'FOR UPDATE' : ''}`,
    [user.id, user.organisationId],
  );
  const student = rows[0];
  if (!student) throw AppError.notFound('Student profile not found');
  if (student.gender !== 'female') throw AppError.forbidden('Smart cards are for students of the girls’ hostels');
  return { ...student, phone: safeDecrypt(student.phone) };
}

const personView = (p) => ({
  id: p.id,
  slot: p.slot,
  name: p.name,
  phone: safeDecrypt(p.phone),
  requestId: p.requestId,
  createdAt: p.createdAt,
});

const PERSON_COLUMNS = `p.id, p.slot, p.full_name AS name, p.phone, p.request_id AS requestId, p.created_at AS createdAt`;

/** What the card shows now: per person, the entry of the latest approved submission. */
async function currentPeople(studentId, conn = pool) {
  const [rows] = await conn.query(
    `SELECT ${PERSON_COLUMNS}
       FROM smart_card_people p
       JOIN smart_card_requests q ON q.id = p.request_id AND q.status = 'approved'
      WHERE p.student_id = ?
      ORDER BY q.manager_at DESC, q.id DESC`,
    [studentId],
  );
  const bySlot = new Map();
  for (const row of rows) if (!bySlot.has(row.slot)) bySlot.set(row.slot, row);
  return SLOTS.filter((slot) => bySlot.has(slot)).map((slot) => personView(bySlot.get(slot)));
}

const REQUEST_SELECT = `
  SELECT q.id, q.type, q.reason, q.status, q.warden_note AS wardenNote, q.warden_at AS wardenAt,
         w.name AS wardenName, q.manager_note AS managerNote, q.manager_at AS managerAt, m.name AS managerName,
         q.created_at AS createdAt, s.id AS studentId, u.name AS studentName, s.register_no AS registerNo,
         h.name AS hostelName,
         (SELECT r.room_number FROM allocations a JOIN rooms r ON r.id = a.room_id
           WHERE a.student_id = s.id AND a.status = 'active' LIMIT 1) AS roomNumber`;

const REQUEST_FROM = `
    FROM smart_card_requests q
    JOIN students s ON s.id = q.student_id
    JOIN users u ON u.id = s.user_id
    LEFT JOIN allocations al ON al.student_id = s.id AND al.status = 'active'
    LEFT JOIN rooms rm ON rm.id = al.room_id
    LEFT JOIN hostels h ON h.id = rm.hostel_id
    LEFT JOIN users w ON w.id = q.warden_id
    LEFT JOIN users m ON m.id = q.manager_id`;

/** Staff see submissions of girls in their own scope (warden: assigned rooms; managers: girls' hostels). */
function staffScope(user) {
  const scope = studentActiveRoomScope(user);
  return new Where().add('q.organisation_id = ?', user.organisationId).add(scope.sql, ...scope.params);
}

async function peopleOf(requestIds, conn = pool) {
  const map = new Map();
  if (!requestIds.length) return map;
  const [rows] = await conn.query(
    `SELECT ${PERSON_COLUMNS} FROM smart_card_people p WHERE p.request_id IN (?)
      ORDER BY FIELD(p.slot, 'student', 'father', 'mother', 'guardian')`,
    [requestIds],
  );
  for (const row of rows) {
    if (!map.has(row.requestId)) map.set(row.requestId, []);
    map.get(row.requestId).push(personView(row));
  }
  return map;
}

/** Which approval step, if any, this user performs. Org admin stands in only where that role is switched off. */
async function stepsFor(user) {
  if (user.role === 'warden') return ['pending_warden'];
  if (user.role === 'girls_hostel_manager') return ['pending_manager'];
  if (user.role !== 'org_admin') return [];
  const sides = await roleSidesOf(user.organisationId);
  const steps = [];
  if (!sides.warden.includes('female')) steps.push('pending_warden');
  if (!sides.girls_hostel_manager.includes('female')) steps.push('pending_manager');
  return steps;
}

async function listRequests(user, query) {
  const pagination = getPagination(query);
  const where = staffScope(user);
  if (query.search) {
    const like = likeParam(query.search);
    where.add('(u.name LIKE ? OR s.register_no LIKE ?)', like, like);
  }
  if (query.status === 'open') where.add('q.status IN (?)', OPEN_STATUSES);
  else where.addIf(query.status, 'q.status = ?', query.status);
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total ${REQUEST_FROM} ${where.toSql()}`, where.params);
  const [rows] = await pool.query(
    `${REQUEST_SELECT} ${REQUEST_FROM} ${where.toSql()}
      ORDER BY FIELD(q.status, 'pending_warden', 'pending_manager') = 0, q.created_at DESC, q.id DESC
      LIMIT ? OFFSET ?`,
    [...where.params, pagination.limit, pagination.offset],
  );
  const steps = await stepsFor(user);
  return { rows: rows.map((r) => ({ ...r, canReview: steps.includes(r.status) })), total, pagination };
}

/** One submission with its entries and, for a replacement, what the card shows today. */
async function getRequest(user, id) {
  const where = staffScope(user).add('q.id = ?', id);
  const [rows] = await pool.query(`${REQUEST_SELECT} ${REQUEST_FROM} ${where.toSql()}`, where.params);
  const request = rows[0];
  if (!request) throw AppError.notFound('Smart card request not found');
  const people = (await peopleOf([request.id])).get(request.id) || [];
  const current = await currentPeople(request.studentId);
  const steps = await stepsFor(user);
  return { ...request, people, current, canReview: steps.includes(request.status) };
}

/** Which of these submissions a staff member may see (same scope as the list); used by live updates. */
async function visibleIds(user, ids) {
  const where = staffScope(user).add('q.id IN (?)', ids);
  const [rows] = await pool.query(`SELECT q.id ${REQUEST_FROM} ${where.toSql()}`, where.params);
  return rows.map((r) => r.id);
}

/** The signed-in student's card, her open submission and the last rejection. */
async function mine(user) {
  const student = await studentOf(user);
  const [rows] = await pool.query(`${REQUEST_SELECT} ${REQUEST_FROM} WHERE q.student_id = ? ORDER BY q.id DESC`, [
    student.id,
  ]);
  const people = await peopleOf(rows.map((r) => r.id));
  const withPeople = rows.map((r) => ({ ...r, people: people.get(r.id) || [] }));
  const current = await currentPeople(student.id);
  const open = withPeople.find((r) => OPEN_STATUSES.includes(r.status)) || null;
  const latest = withPeople[0];
  return {
    student,
    issued: current.length > 0,
    people: current,
    open,
    rejected: latest?.status === 'rejected' ? latest : null,
    history: withPeople,
  };
}

/**
 * A first card (issued at once) or a replacement (waits for approval). `entries`: [{ slot, name, phone, photo? }]. In a replacement an entry
 * without a new photo keeps the photo on the card (only the name or number changes).
 */
async function submit(user, { entries, reason }) {
  const id = await withTransaction(async (conn) => {
    const student = await studentOf(user, conn, { lock: true });
    if (!student.hostelName) {
      throw new AppError(409, 'NO_ACTIVE_ALLOCATION', 'You need a hostel room to apply for a smart card');
    }
    const [open] = await conn.query('SELECT id FROM smart_card_requests WHERE student_id = ? AND status IN (?)', [
      student.id,
      OPEN_STATUSES,
    ]);
    if (open.length) throw AppError.conflict('Your last submission is still waiting for approval');

    const current = new Map((await currentPeople(student.id, conn)).map((p) => [p.slot, p]));
    const type = current.size ? 'replace' : 'issue';
    const bySlot = new Map(entries.map((e) => [e.slot, e]));
    if (type === 'issue') {
      const missing = (slot) => !bySlot.has(slot);
      if (missing('student')) throw fieldError('student', 'Add your own photo');
      if (missing('guardian') && (missing('father') || missing('mother'))) {
        throw fieldError('guardian', 'Add both parents, or a guardian');
      }
    } else if (!reason) {
      throw fieldError('reason', 'Say why you are changing the card');
    }

    const rows = [];
    for (const entry of entries) {
      let { photo } = entry;
      if (!photo) {
        const existing = current.get(entry.slot);
        if (!existing) throw fieldError(entry.slot, 'Add a photo');
        const [[kept]] = await conn.query(
          'SELECT mime_type AS mimeType, file_size AS fileSize, photo AS buffer FROM smart_card_people WHERE id = ?',
          [existing.id],
        );
        photo = kept;
      }
      rows.push({ ...entry, photo });
    }

    const [result] = await conn
      .query(
        'INSERT INTO smart_card_requests (organisation_id, student_id, type, status, reason) VALUES (?, ?, ?, ?, ?)',
        [
          user.organisationId,
          student.id,
          type,
          type === 'issue' ? 'approved' : 'pending_warden',
          type === 'replace' ? reason : null,
        ],
      )
      .catch((err) => {
        if (err.code === 'ER_DUP_ENTRY') throw AppError.conflict('Your last submission is still waiting for approval');
        throw err;
      });
    // One INSERT per row: several photos in a single statement can exceed the server's packet limit.
    for (const row of rows) {
      await conn.query(
        `INSERT INTO smart_card_people
           (organisation_id, request_id, student_id, slot, full_name, phone, mime_type, file_size, photo)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          user.organisationId,
          result.insertId,
          student.id,
          row.slot,
          row.name,
          encrypt(row.phone),
          row.photo.mimeType,
          row.photo.fileSize,
          row.photo.buffer,
        ],
      );
    }
    await logAudit(
      {
        organisationId: user.organisationId,
        userId: user.id,
        action: 'create',
        entity: 'smart_card_requests',
        entityId: result.insertId,
        meta: { type, slots: rows.map((r) => r.slot) },
      },
      conn,
    );
    return result.insertId;
  });
  return { id };
}

const fieldError = (field, message) => AppError.badRequest(message, { [field]: message });

/** Changes only: warden first, then the girls' hostel manager. A rejection at either step ends the submission. */
async function review(user, id, { decision, note }) {
  const before = await getRequest(user, id);
  const steps = await stepsFor(user);
  if (!OPEN_STATUSES.includes(before.status)) throw AppError.conflict(`This submission is already ${before.status}`);
  if (!steps.includes(before.status)) {
    throw AppError.forbidden(
      before.status === 'pending_warden'
        ? 'The warden has to approve this first'
        : 'This submission is waiting for the girls’ hostel manager',
    );
  }
  if (decision === 'rejected' && !note) throw fieldError('note', 'Tell the student why');

  const step = before.status === 'pending_warden' ? 'warden' : 'manager';
  const next = decision === 'rejected' ? 'rejected' : step === 'warden' ? 'pending_manager' : 'approved';
  await withTransaction(async (conn) => {
    const [result] = await conn.query(
      `UPDATE smart_card_requests
          SET status = ?, ${step}_id = ?, ${step}_at = UTC_TIMESTAMP(), ${step}_note = ?
        WHERE id = ? AND status = ?`,
      [next, user.id, note ?? null, id, before.status],
    );
    if (!result.affectedRows) throw AppError.conflict('Someone else has just reviewed this submission');
    await logAudit(
      {
        organisationId: user.organisationId,
        userId: user.id,
        action: `smart_card_${step}_${decision}`,
        entity: 'smart_card_requests',
        entityId: id,
      },
      conn,
    );
  });
  return getRequest(user, id);
}

/** The current card of a student, for staff and Security. */
async function cardOfStudent(user, studentId) {
  const where = new Where().add('s.id = ? AND s.organisation_id = ?', studentId, user.organisationId);
  if (user.role !== 'security') {
    const scope = studentActiveRoomScope(user);
    where.add(scope.sql, ...scope.params);
  }
  const [rows] = await pool.query(
    `SELECT s.id AS studentId, u.name AS studentName, s.register_no AS registerNo, h.name AS hostelName,
            r.room_number AS roomNumber
       FROM students s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN allocations a ON a.student_id = s.id AND a.status = 'active'
       LEFT JOIN rooms r ON r.id = a.room_id
       LEFT JOIN hostels h ON h.id = r.hostel_id
     ${where.toSql()}`,
    where.params,
  );
  if (!rows[0]) throw AppError.notFound('Student not found');
  return { ...rows[0], people: await currentPeople(studentId) };
}

/**
 * A photo: the student's own; staff in scope (any submission); Security only what is on an issued card.
 */
async function photo(user, personId) {
  const [rows] = await pool.query(
    `SELECT p.student_id AS studentId, p.mime_type AS mimeType, p.photo AS data, s.user_id AS userId
       FROM smart_card_people p JOIN students s ON s.id = p.student_id
      WHERE p.id = ? AND p.organisation_id = ?`,
    [personId, user.organisationId],
  );
  const row = rows[0];
  const notFound = AppError.notFound('Photo not found');
  if (!row) throw notFound;
  if (user.role === 'student') {
    if (row.userId !== user.id) throw notFound;
  } else if (user.role === 'security') {
    const current = await currentPeople(row.studentId);
    if (!current.some((p) => p.id === Number(personId))) throw notFound;
  } else {
    const where = staffScope(user).add('p.id = ?', personId);
    const [seen] = await pool.query(
      `SELECT p.id ${REQUEST_FROM} JOIN smart_card_people p ON p.request_id = q.id ${where.toSql()}`,
      where.params,
    );
    if (!seen.length) throw notFound;
  }
  return row;
}

module.exports = {
  SLOTS,
  mine,
  submit,
  listRequests,
  getRequest,
  visibleIds,
  review,
  cardOfStudent,
  currentPeople,
  photo,
};
