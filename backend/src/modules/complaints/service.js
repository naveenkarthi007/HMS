const { pool } = require('../../config/db');
const AppError = require('../../utils/AppError');
const { getPagination, getSort, likeParam, Where } = require('../../utils/pagination');
const { logAudit } = require('../audit/service');
const { studentActiveRoomScope, wardenRoomMatchSql, caretakerRoomMatchSql } = require('../hostels/service');
const { ROLE_SIDE_COLUMNS } = require('../../utils/roles');

const SORTS = {
  createdAt: 'c.created_at',
  status: "FIELD(c.status, 'open', 'in_progress', 'resolved', 'closed')",
  title: 'c.title',
};

const FROM = `
    FROM complaints c
    JOIN students s ON s.id = c.student_id
    JOIN users u ON u.id = s.user_id
    JOIN hostels h ON h.id = c.hostel_id
    LEFT JOIN users au ON au.id = c.assigned_to`;

const EFFECTIVE_FLOOR_SQL = `COALESCE(c.floor, (SELECT r.floor FROM allocations a JOIN rooms r ON r.id = a.room_id WHERE a.student_id = s.id AND a.status = 'active' LIMIT 1))`;
const EFFECTIVE_ROOM_SQL = `COALESCE(c.room_number, (SELECT r.room_number FROM allocations a JOIN rooms r ON r.id = a.room_id WHERE a.student_id = s.id AND a.status = 'active' LIMIT 1))`;

const SELECT = `
  SELECT c.id, c.category, c.title, c.description, c.status, c.resolved_at AS resolvedAt,
         c.created_at AS createdAt, c.updated_at AS updatedAt,
         s.id AS studentId, u.name AS studentName, s.register_no AS registerNo, u.gender,
         h.id AS hostelId, h.name AS hostelName,
         ${EFFECTIVE_FLOOR_SQL} AS floor,
         c.assigned_to AS assignedTo, au.name AS assignedToName,
         ${EFFECTIVE_ROOM_SQL} AS roomNumber
  ${FROM}`;

function caretakerComplaintRuleSql(alias = '_ca') {
  return `(
    ${alias}.scope_type = 'hostel'
    OR (${alias}.scope_type = 'floor' AND ${alias}.floor = c.floor)
    OR (c.room_number IS NOT NULL AND ${alias}.scope_type = 'room' AND ${alias}.room_number = c.room_number)
    OR (c.room_number IS NOT NULL AND ${alias}.scope_type = 'room_range' AND (
      (${alias}.room_start REGEXP '^[0-9]+$' AND ${alias}.room_end REGEXP '^[0-9]+$'
        AND c.room_number REGEXP '^[0-9]+$'
        AND CAST(c.room_number AS UNSIGNED) BETWEEN CAST(${alias}.room_start AS UNSIGNED) AND CAST(${alias}.room_end AS UNSIGNED))
      OR
      (NOT (${alias}.room_start REGEXP '^[0-9]+$' AND ${alias}.room_end REGEXP '^[0-9]+$')
        AND c.room_number BETWEEN ${alias}.room_start AND ${alias}.room_end)
    ))
  )`;
}

function scopeWhere(user) {
  const where = new Where();
  if (user.role === 'student') {
    where.add('s.user_id = ? AND s.organisation_id = ?', user.id, user.organisationId);
  } else if (user.role === 'caretaker') {
    // Caretakers only see complaints belonging to their assigned hostel/floor/room.
    where.add(
      `c.organisation_id = ? AND (
        (c.floor IS NOT NULL AND EXISTS (
          SELECT 1 FROM caretaker_assignments _ca
           WHERE _ca.user_id = ?
             AND _ca.hostel_id = c.hostel_id
             AND ${caretakerComplaintRuleSql('_ca')}
        ))
        OR (c.floor IS NULL AND EXISTS (
          SELECT 1 FROM allocations _a
          JOIN rooms _r ON _r.id = _a.room_id
          WHERE _a.student_id = s.id
            AND _a.status = 'active'
            AND _r.hostel_id = h.id
            AND ${caretakerRoomMatchSql('_r', '?')}
        ))
      )`,
      user.organisationId,
      user.id,
      user.id,
    );
  } else {
    const scope = studentActiveRoomScope(user);
    where.add(scope.sql, ...scope.params);
  }
  return where;
}

async function attachAttachmentLists(rows) {
  if (!rows.length) return rows;
  const ids = rows.map((r) => r.id);
  const [attachments] = await pool.query(
    `SELECT id, complaint_id AS complaintId, file_name AS fileName, mime_type AS mimeType,
            file_size AS fileSize, created_at AS createdAt
       FROM complaint_attachments
      WHERE complaint_id IN (?)
      ORDER BY id ASC`,
    [ids],
  );
  const byComplaint = new Map();
  for (const att of attachments) {
    const listForComplaint = byComplaint.get(att.complaintId) || [];
    listForComplaint.push({
      id: att.id,
      fileName: att.fileName,
      mimeType: att.mimeType,
      fileSize: att.fileSize,
      createdAt: att.createdAt,
      url: `/complaints/${att.complaintId}/attachments/${att.id}`,
    });
    byComplaint.set(att.complaintId, listForComplaint);
  }
  for (const row of rows) {
    row.attachments = byComplaint.get(row.id) || [];
  }
  return rows;
}

async function list(user, query) {
  const pagination = getPagination(query);
  const where = scopeWhere(user);
  if (query.search) {
    const like = likeParam(query.search);
    where.add('(c.title LIKE ? OR u.name LIKE ? OR s.register_no LIKE ?)', like, like, like);
  }
  where.addIf(query.gender, 'u.gender = ?', query.gender);
  where.addIf(query.hostelId, 'c.hostel_id = ?', query.hostelId);
  where.addIf(query.status, 'c.status = ?', query.status);
  where.addIf(query.category, 'c.category = ?', query.category);
  where.addIf(query.floor, `${EFFECTIVE_FLOOR_SQL} = ?`, query.floor);

  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total ${FROM} ${where.toSql()}`, where.params);
  const [rows] = await pool.query(
    `${SELECT} ${where.toSql()} ORDER BY ${getSort(query.sort, SORTS, 'c.created_at DESC, c.id DESC')} LIMIT ? OFFSET ?`,
    [...where.params, pagination.limit, pagination.offset],
  );
  await attachAttachmentLists(rows);
  return { rows, total, pagination };
}

async function getById(user, id) {
  const where = scopeWhere(user).add('c.id = ?', id);
  const [rows] = await pool.query(`${SELECT} ${where.toSql()}`, where.params);
  if (!rows[0]) throw AppError.notFound('Complaint not found');
  await attachAttachmentLists(rows);
  return rows[0];
}

/** Which of these records the user may see (same scope as the list); used by live updates. */
async function visibleIds(user, ids) {
  const where = scopeWhere(user).add('c.id IN (?)', ids);
  const [rows] = await pool.query(`SELECT c.id ${FROM} ${where.toSql()}`, where.params);
  return rows.map((r) => r.id);
}

async function getAttachment(user, complaintId, attachmentId) {
  await getById(user, complaintId);
  const [rows] = await pool.query(
    `SELECT id, file_name AS fileName, mime_type AS mimeType, file_size AS fileSize, data
       FROM complaint_attachments
      WHERE id = ? AND complaint_id = ?`,
    [attachmentId, complaintId],
  );
  if (!rows[0]) throw AppError.notFound('Attachment not found');
  return rows[0];
}

async function findResponsibleCaretaker(conn, organisationId, gender, roomId) {
  const caretakerColumn = ROLE_SIDE_COLUMNS.caretaker[gender] || ROLE_SIDE_COLUMNS.caretaker.male;
  const [rows] = await conn.query(
    `SELECT u.id,
            (SELECT MIN(FIELD(_ca.scope_type, 'floor', 'room', 'room_range', 'hostel'))
               FROM caretaker_assignments _ca
              WHERE _ca.user_id = u.id
                AND _ca.hostel_id = r.hostel_id
                AND (
                  _ca.scope_type = 'hostel'
                  OR (_ca.scope_type = 'floor' AND _ca.floor = r.floor)
                  OR (_ca.scope_type = 'room' AND _ca.room_number = r.room_number)
                  OR (_ca.scope_type = 'room_range' AND (
                    (_ca.room_start REGEXP '^[0-9]+$' AND _ca.room_end REGEXP '^[0-9]+$'
                      AND r.room_number REGEXP '^[0-9]+$'
                      AND CAST(r.room_number AS UNSIGNED) BETWEEN CAST(_ca.room_start AS UNSIGNED) AND CAST(_ca.room_end AS UNSIGNED))
                    OR
                    (NOT (_ca.room_start REGEXP '^[0-9]+$' AND _ca.room_end REGEXP '^[0-9]+$')
                      AND r.room_number BETWEEN _ca.room_start AND _ca.room_end)
                  ))
                )) AS matchPriority
       FROM users u
       JOIN organisations _o ON _o.id = u.organisation_id
       JOIN rooms r ON r.id = ?
      WHERE u.organisation_id = ?
        AND u.role = 'caretaker'
        AND u.is_active = 1
        AND u.hostel_gender = ?
        AND _o.${caretakerColumn} = 1
        AND ${caretakerRoomMatchSql('r', 'u.id')}
      ORDER BY matchPriority ASC, u.id ASC
      LIMIT 1`,
    [roomId, organisationId, gender],
  );
  return rows[0]?.id ?? null;
}

async function create(user, body, files = []) {
  const [rows] = await pool.query(
    `SELECT s.id AS student_id, u.gender, r.id AS room_id, r.hostel_id, r.floor, r.room_number
       FROM students s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN allocations a ON a.student_id = s.id AND a.status = 'active'
       LEFT JOIN rooms r ON r.id = a.room_id
      WHERE s.user_id = ? AND s.organisation_id = ?`,
    [user.id, user.organisationId],
  );
  const student = rows[0];
  if (!student) throw AppError.notFound('Student profile not found');
  if (!student.hostel_id) {
    throw new AppError(409, 'NO_ACTIVE_ALLOCATION', 'You need an active room allocation to raise a complaint');
  }

  const conn = await pool.getConnection();
  let complaintId;
  let assignedCaretakerId = null;
  try {
    await conn.beginTransaction();
    assignedCaretakerId = await findResponsibleCaretaker(conn, user.organisationId, student.gender, student.room_id);
    const [result] = await conn.query(
      `INSERT INTO complaints
         (organisation_id, student_id, hostel_id, floor, room_number, category, title, description, assigned_to)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        user.organisationId,
        student.student_id,
        student.hostel_id,
        student.floor,
        student.room_number,
        body.category,
        body.title,
        body.description,
        assignedCaretakerId,
      ],
    );
    complaintId = result.insertId;

    for (const file of files) {
      await conn.query(
        `INSERT INTO complaint_attachments (organisation_id, complaint_id, file_name, mime_type, file_size, data)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [user.organisationId, complaintId, file.fileName, file.mimeType, file.fileSize, file.buffer],
      );
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  await logAudit({
    organisationId: user.organisationId,
    userId: user.id,
    action: 'create',
    entity: 'complaints',
    entityId: complaintId,
    ...(files.length || assignedCaretakerId
      ? { meta: { ...(files.length ? { attachmentCount: files.length } : {}), ...(assignedCaretakerId ? { assignedTo: assignedCaretakerId } : {}) } }
      : {}),
  });
  return getById(user, complaintId);
}

async function update(user, id, body) {
  if (user.role === 'warden') {
    throw AppError.forbidden('Wardens have view-only access to complaints');
  }
  const complaint = await getById(user, id);
  if (user.role === 'caretaker' && body.assignedTo !== undefined && body.assignedTo !== user.id) {
    throw AppError.forbidden('Caretakers cannot reassign complaints to other staff');
  }
  const sets = [];
  const params = [];

  if (body.assignedTo !== undefined && body.assignedTo !== null) {
    const caretakerColumn = ROLE_SIDE_COLUMNS.caretaker[complaint.gender] || ROLE_SIDE_COLUMNS.caretaker.male;
    const [staff] = await pool.query(
      `SELECT u.id FROM users u
        WHERE u.id = ? AND u.organisation_id = ? AND u.is_active = 1
          AND (u.role = 'org_admin'
               OR (u.role = 'caretaker' AND u.hostel_gender = ?
                   AND EXISTS (SELECT 1 FROM organisations _o WHERE _o.id = u.organisation_id AND _o.${caretakerColumn} = 1)
                   AND (
                     EXISTS (
                       SELECT 1 FROM allocations _a JOIN rooms _r ON _r.id = _a.room_id
                        WHERE _a.student_id = ? AND _a.status = 'active' AND ${caretakerRoomMatchSql('_r', 'u.id')}
                     )
                     OR (
                       NOT EXISTS (SELECT 1 FROM allocations _a2 WHERE _a2.student_id = ? AND _a2.status = 'active')
                       AND EXISTS (SELECT 1 FROM caretaker_assignments ca WHERE ca.user_id = u.id AND ca.hostel_id = ?)
                     )
                   ))
               OR (u.role IN ('boys_hostel_manager', 'girls_hostel_manager') AND u.gender = ?)
               OR (u.role = 'warden' AND (
                 EXISTS (
                   SELECT 1 FROM allocations _a JOIN rooms _r ON _r.id = _a.room_id
                    WHERE _a.student_id = ? AND _a.status = 'active' AND ${wardenRoomMatchSql('_r', 'u.id')}
                 )
                 OR (
                   NOT EXISTS (SELECT 1 FROM allocations _a2 WHERE _a2.student_id = ? AND _a2.status = 'active')
                   AND EXISTS (SELECT 1 FROM warden_assignments wa WHERE wa.user_id = u.id AND wa.hostel_id = ?)
                 )
               )))`,
      [
        body.assignedTo,
        user.organisationId,
        complaint.gender,
        complaint.studentId,
        complaint.studentId,
        complaint.hostelId,
        complaint.gender,
        complaint.studentId,
        complaint.studentId,
        complaint.hostelId,
      ],
    );
    if (!staff[0]) {
      throw AppError.badRequest(
        'Complaints can only be assigned to an admin, hostel manager, caretaker or a warden of this hostel',
        {
          assignedTo: 'Invalid assignee',
        },
      );
    }
  }
  if (body.assignedTo !== undefined) {
    sets.push('assigned_to = ?');
    params.push(body.assignedTo);
  }
  if (body.status !== undefined) {
    sets.push('status = ?');
    params.push(body.status);
    if (body.status === 'resolved' || body.status === 'closed') {
      sets.push('resolved_at = COALESCE(resolved_at, CURRENT_TIMESTAMP)');
    } else {
      sets.push('resolved_at = NULL');
    }
    if (
      (body.status === 'in_progress' || body.status === 'resolved' || body.status === 'closed') &&
      body.assignedTo === undefined &&
      !complaint.assignedTo &&
      !user.platformView
    ) {
      sets.push('assigned_to = ?');
      params.push(user.id);
    }
  }
  await pool.query(`UPDATE complaints SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
  await logAudit({
    organisationId: user.organisationId,
    userId: user.id,
    action: 'update',
    entity: 'complaints',
    entityId: id,
    meta: body,
  });
  return getById(user, id);
}

module.exports = { list, getById, visibleIds, getAttachment, create, update };
