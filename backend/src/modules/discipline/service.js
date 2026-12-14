const { pool, withTransaction } = require('../../config/db');
const AppError = require('../../utils/AppError');
const { getPagination, getSort, likeParam, Where } = require('../../utils/pagination');
const { logAudit } = require('../audit/service');
const { getManagedGender } = require('../../utils/roles');
const { assignedRoomMatchSql } = require('../hostels/service');

/** Flow: open → action_taken → closed; a closed issue can be reopened. Nothing is ever edited or deleted. */

const SORTS = {
  createdAt: 'd.created_at',
  incidentDate: 'd.incident_date',
  status: "FIELD(d.status, 'open', 'action_taken', 'closed')",
};

const FROM = `
    FROM disciplinary_issues d
    JOIN students s ON s.id = d.student_id
    JOIN users u ON u.id = s.user_id
    LEFT JOIN hostels h ON h.id = d.hostel_id`;

const SELECT = `
  SELECT d.id, d.category, d.incident_date AS incidentDate, d.description, d.status,
         d.reported_by_name AS reportedByName, d.reported_by_role AS reportedByRole,
         d.closed_at AS closedAt, d.created_at AS createdAt, d.updated_at AS updatedAt,
         s.id AS studentId, u.name AS studentName, s.register_no AS registerNo, u.gender,
         h.id AS hostelId, h.name AS hostelName, d.floor, d.room_number AS roomNumber
  ${FROM}`;

/**
 * Whose issues a user looks after. Wardens and caretakers: students now living in their assigned rooms. Managers:
 * their side. Org admins: the whole organisation.
 */
function careScope(user) {
  const match = assignedRoomMatchSql(user, '_r');
  if (match) {
    return {
      sql: `EXISTS (SELECT 1 FROM allocations _a JOIN rooms _r ON _r.id = _a.room_id
                     WHERE _a.student_id = s.id AND _a.status = 'active' AND ${match})`,
      params: [user.id],
    };
  }
  const gender = getManagedGender(user);
  return gender ? { sql: 'u.gender = ?', params: [gender] } : { sql: '1 = 1', params: [] };
}

/** Anyone can report any student, so everybody also sees the issues they reported themselves. */
function scopeWhere(user) {
  const care = careScope(user);
  return new Where()
    .add('d.organisation_id = ?', user.organisationId)
    .add(`(${care.sql} OR d.reported_by = ?)`, ...care.params, user.id);
}

/** The person acting; a super admin working inside an organisation is recorded as such. */
const actorOf = (user) => [user.id, user.name, user.realRole || user.role];

async function list(user, query) {
  const pagination = getPagination(query);
  const where = scopeWhere(user);
  if (query.search) {
    const like = likeParam(query.search);
    where.add('(u.name LIKE ? OR s.register_no LIKE ? OR d.description LIKE ?)', like, like, like);
  }
  where.addIf(query.gender, 'u.gender = ?', query.gender);
  where.addIf(query.hostelId, 'd.hostel_id = ?', query.hostelId);
  where.addIf(query.status, 'd.status = ?', query.status);
  where.addIf(query.category, 'd.category = ?', query.category);

  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total ${FROM} ${where.toSql()}`, where.params);
  const [rows] = await pool.query(
    `${SELECT} ${where.toSql()} ORDER BY ${getSort(query.sort, SORTS, 'd.created_at DESC')}, d.id DESC LIMIT ? OFFSET ?`,
    [...where.params, pagination.limit, pagination.offset],
  );
  return { rows, total, pagination };
}

/** For the menu: how many issues wait for action, and the newest one somebody else reported. */
async function summary(user) {
  const where = scopeWhere(user).add("d.status = 'open'");
  const [[row]] = await pool.query(
    `SELECT COUNT(*) AS open, MAX(CASE WHEN d.reported_by <=> ? THEN NULL ELSE d.id END) AS latestId
       ${FROM} ${where.toSql()}`,
    [user.id, ...where.params],
  );
  return { open: Number(row.open), latestId: row.latestId ?? 0 };
}

/** Which of these records the user may see (same scope as the list); used by live updates. */
async function visibleIds(user, ids) {
  const where = scopeWhere(user).add('d.id IN (?)', ids);
  const [rows] = await pool.query(`SELECT d.id ${FROM} ${where.toSql()}`, where.params);
  return rows.map((r) => r.id);
}

async function getRow(user, id) {
  const where = scopeWhere(user).add('d.id = ?', id);
  const [rows] = await pool.query(`${SELECT} ${where.toSql()}`, where.params);
  if (!rows[0]) throw AppError.notFound('Disciplinary issue not found');
  // Somebody who only reported the issue can follow it, but not act on it.
  const care = careScope(user);
  const [[{ canManage }]] = await pool.query(
    `SELECT COUNT(*) AS canManage ${FROM} WHERE d.id = ? AND ${care.sql}`,
    [id, ...care.params],
  );
  return { ...rows[0], canManage: canManage > 0 };
}

async function getById(user, id) {
  const issue = await getRow(user, id);
  const [history] = await pool.query(
    `SELECT id, event, action_type AS actionType, note, actor_name AS actorName, actor_role AS actorRole,
            created_at AS createdAt
       FROM disciplinary_events WHERE issue_id = ? ORDER BY id`,
    [id],
  );
  const [attachments] = await pool.query(
    `SELECT id, file_name AS fileName, mime_type AS mimeType, file_size AS fileSize
       FROM disciplinary_attachments WHERE issue_id = ? ORDER BY id`,
    [id],
  );
  return {
    ...issue,
    history,
    attachments: attachments.map((a) => ({ ...a, url: `/discipline/${id}/attachments/${a.id}` })),
  };
}

async function getAttachment(user, id, attachmentId) {
  await getRow(user, id);
  const [rows] = await pool.query(
    `SELECT file_name AS fileName, mime_type AS mimeType, data
       FROM disciplinary_attachments WHERE id = ? AND issue_id = ?`,
    [attachmentId, id],
  );
  if (!rows[0]) throw AppError.notFound('Attachment not found');
  return rows[0];
}

/** Students whose roll number contains what was typed; the ones starting with it come first. */
async function findStudents(user, search) {
  const like = likeParam(search);
  const [rows] = await pool.query(
    `SELECT s.id, u.name, s.register_no AS registerNo
       FROM students s JOIN users u ON u.id = s.user_id
      WHERE s.organisation_id = ? AND s.register_no LIKE ?
      ORDER BY s.register_no LIKE ? DESC, s.register_no
      LIMIT 10`,
    [user.organisationId, like, like.slice(1)],
  );
  return rows;
}

async function addEvent(conn, user, issueId, { event, actionType = null, note = null }) {
  await conn.query(
    `INSERT INTO disciplinary_events
       (organisation_id, issue_id, event, action_type, note, actor_id, actor_name, actor_role)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [user.organisationId, issueId, event, actionType, note, ...actorOf(user)],
  );
}

async function create(user, body, files = []) {
  const [[student]] = await pool.query(
    `SELECT s.id, r.hostel_id AS hostelId, r.floor, r.room_number AS roomNumber
       FROM students s
       LEFT JOIN allocations a ON a.student_id = s.id AND a.status = 'active'
       LEFT JOIN rooms r ON r.id = a.room_id
      WHERE s.organisation_id = ? AND s.register_no = ?
      LIMIT 1`,
    [user.organisationId, body.registerNo],
  );
  if (!student) {
    throw AppError.badRequest('No student has this roll number', { registerNo: 'No student has this roll number' });
  }
  const issueId = await withTransaction(async (conn) => {
    const [result] = await conn.query(
      `INSERT INTO disciplinary_issues
         (organisation_id, student_id, hostel_id, floor, room_number, category, incident_date, description,
          reported_by, reported_by_name, reported_by_role)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        user.organisationId,
        student.id,
        student.hostelId,
        student.floor,
        student.roomNumber,
        body.category,
        body.incidentDate,
        body.description,
        ...actorOf(user),
      ],
    );
    const id = result.insertId;
    for (const file of files) {
      await conn.query(
        `INSERT INTO disciplinary_attachments (organisation_id, issue_id, file_name, mime_type, file_size, data)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [user.organisationId, id, file.fileName, file.mimeType, file.fileSize, file.buffer],
      );
    }
    await addEvent(conn, user, id, { event: 'reported' });
    await logAudit(
      {
        organisationId: user.organisationId,
        userId: user.id,
        action: 'create',
        entity: 'disciplinary_issues',
        entityId: id,
        meta: { studentId: student.id, category: body.category },
      },
      conn,
    );
    return id;
  });
  return getById(user, issueId);
}

/** Moves an issue on. The row is locked, so two people acting at once cannot both close it. */
async function step(user, id, { event, from, to, refusal, actionType, note }) {
  const issue = await getRow(user, id);
  if (!issue.canManage) throw AppError.forbidden('Only staff who look after this student can do this');
  await withTransaction(async (conn) => {
    const [[row]] = await conn.query('SELECT status FROM disciplinary_issues WHERE id = ? FOR UPDATE', [id]);
    if (!row) throw AppError.notFound('Disciplinary issue not found');
    if (!from.includes(row.status)) throw AppError.conflict(refusal);
    await conn.query(
      `UPDATE disciplinary_issues SET status = ?, closed_at = ${to === 'closed' ? 'CURRENT_TIMESTAMP' : 'NULL'} WHERE id = ?`,
      [to, id],
    );
    await addEvent(conn, user, id, { event, actionType, note });
    await logAudit(
      {
        organisationId: user.organisationId,
        userId: user.id,
        action: event === 'action' ? 'action_taken' : event,
        entity: 'disciplinary_issues',
        entityId: id,
        meta: { from: row.status, to, ...(actionType ? { actionType } : {}) },
      },
      conn,
    );
  });
  return getById(user, id);
}

const recordAction = (user, id, { actionType, note }) =>
  step(user, id, {
    event: 'action',
    from: ['open', 'action_taken'],
    to: 'action_taken',
    refusal: 'This issue is closed. Reopen it before recording an action.',
    actionType,
    note,
  });

const close = (user, id, { note }) =>
  step(user, id, {
    event: 'closed',
    from: ['open', 'action_taken'],
    to: 'closed',
    refusal: 'This issue is already closed',
    note,
  });

const reopen = (user, id, { note }) =>
  step(user, id, {
    event: 'reopened',
    from: ['closed'],
    to: 'open',
    refusal: 'Only a closed issue can be reopened',
    note,
  });

module.exports = {
  list,
  summary,
  visibleIds,
  getById,
  getAttachment,
  findStudents,
  create,
  recordAction,
  close,
  reopen,
};
