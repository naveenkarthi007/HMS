const { pool, withTransaction } = require('../../config/db');
const AppError = require('../../utils/AppError');
const { localDateTime } = require('../../utils/dates');
const { logAudit } = require('../audit/service');
const { wardenRoomMatchSql } = require('../hostels/service');
const { codeMatches, revealCode } = require('./codes');
const service = require('./service');

/**
 * Attendance by OTP, photos and review.
 *
 *  Codes:      the organiser sets a Start OTP and an End OTP when scheduling, and reads them out in the meeting.
 *  Attendance: each invitee enters the Start OTP (from 15 min before the start until `startCodeMinutes` after it)
 *              and then the End OTP (from `endBeforeMinutes` before the end until `endAfterMinutes` after it).
 *              Both entered = attended. MAX_FAILURES wrong tries lock that step for LOCK_MINUTES.
 *  Photos:     once the meeting has started the organiser uploads 1–5 photos. Warden / hostel manager meetings then
 *              wait for review (and can be replaced while pending or after a rejection); org admin meetings are
 *              approved automatically, photos optional.
 *  End/extend: the organiser may end the meeting early (End OTP opens at once) or extend its end time, from the
 *              start until the End OTP window closes; never after ending.
 *  Report:     who was invited (groups resolved now), who attended (both OTPs), started only, not attended.
 *  Review:     warden meetings → hostel manager of the warden's side / org admin / super admin;
 *              hostel manager meetings → org admin / super admin. Every step is audit-logged.
 */

const MAX_FAILURES = 5;
const LOCK_MINUTES = 10;

function audit(user, action, meetingId, meta, conn) {
  return logAudit(
    { organisationId: user.organisationId, userId: user.id, action, entity: 'meetings', entityId: meetingId, meta },
    conn,
  );
}

const windowText = (w) => `${localDateTime(w.from)} and ${localDateTime(w.until).slice(11)}`;

/* ---------------------------------------------------------------- settings */

async function getSettings(user) {
  return service.meetingSettings(user.organisationId);
}

async function updateSettings(user, body) {
  const before = await service.meetingSettings(user.organisationId);
  await pool.query(
    `UPDATE organisations SET meeting_start_otp_minutes = ?, meeting_end_otp_before_minutes = ?,
            meeting_end_otp_after_minutes = ?
      WHERE id = ?`,
    [body.startCodeMinutes, body.endBeforeMinutes, body.endAfterMinutes, user.organisationId],
  );
  await logAudit({
    organisationId: user.organisationId,
    userId: user.id,
    action: 'update',
    entity: 'meeting_settings',
    entityId: user.organisationId,
    meta: { before, after: body },
  });
  return getSettings(user);
}

/* ---------------------------------------------------------------- codes */

/** The meeting's two OTPs, for its organiser to announce. */
async function getCodes(user, id) {
  const meeting = await service.getById(user, id);
  if (!meeting.canSeeCodes) throw AppError.forbidden('Only the organiser can see the meeting codes');
  const [[row]] = await pool.query(
    'SELECT start_code_encrypted AS startCode, end_code_encrypted AS endCode FROM meetings WHERE id = ?',
    [id],
  );
  return {
    startCode: revealCode(row.startCode),
    endCode: revealCode(row.endCode),
    startWindow: meeting.startWindow,
    endWindow: meeting.endWindow,
  };
}

/* ---------------------------------------------------------------- attendance */

/** An invitee enters the Start or End OTP. */
async function attend(user, id, { purpose, code }) {
  const meeting = await service.getById(user, id);
  if (!meeting.isInvitee) throw AppError.forbidden('You are not invited to this meeting');
  if (meeting.isCancelled) throw AppError.conflict('This meeting is cancelled');
  const me = meeting.myAttendance;
  const window = purpose === 'start' ? meeting.startWindow : meeting.endWindow;
  const label = purpose === 'start' ? 'Start' : 'End';
  if (purpose === 'start' && me.startedAt) throw AppError.conflict('You have already started this meeting');
  if (purpose === 'end') {
    if (!me.startedAt) throw AppError.conflict('Enter the Start OTP first');
    if (me.endedAt) throw AppError.conflict('You have already ended this meeting');
  }
  const now = Date.now();
  if (now < new Date(window.from).getTime() || now > new Date(window.until).getTime()) {
    throw AppError.badRequest(`The ${label} OTP can be entered between ${windowText(window)}`);
  }

  return withTransaction(async (conn) => {
    await conn.query(
      `INSERT INTO meeting_attendance (organisation_id, meeting_id, user_id) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE id = id`,
      [user.organisationId, id, user.id],
    );
    const [[row]] = await conn.query(
      `SELECT a.id, a.started_at AS startedAt, a.ended_at AS endedAt, a.start_failures AS startFailures,
              a.end_failures AS endFailures, a.last_failed_at AS lastFailedAt,
              m.start_code_hmac AS startHmac, m.end_code_hmac AS endHmac
         FROM meeting_attendance a JOIN meetings m ON m.id = a.meeting_id
        WHERE a.meeting_id = ? AND a.user_id = ? FOR UPDATE`,
      [id, user.id],
    );
    const failuresCol = purpose === 'start' ? 'start_failures' : 'end_failures';
    let failures = purpose === 'start' ? row.startFailures : row.endFailures;
    const lockedUntil = row.lastFailedAt ? new Date(row.lastFailedAt).getTime() + LOCK_MINUTES * 60000 : 0;
    if (failures >= MAX_FAILURES) {
      if (now < lockedUntil) {
        await audit(user, 'otp_failed', id, { purpose, reason: 'locked' }, conn);
        const wait = Math.ceil((lockedUntil - now) / 60000);
        const message = `Too many wrong tries. Try again in ${wait} min.`;
        return { error: new AppError(429, 'TOO_MANY_ATTEMPTS', message, { code: message }) };
      }
      failures = 0; // the lock has passed: start counting again
      await conn.query(`UPDATE meeting_attendance SET ${failuresCol} = 0 WHERE id = ?`, [row.id]);
    }

    const stored = purpose === 'start' ? row.startHmac : row.endHmac;
    if (!codeMatches(id, purpose, code, stored)) {
      await conn.query(
        `UPDATE meeting_attendance SET ${failuresCol} = ${failuresCol} + 1, last_failed_at = UTC_TIMESTAMP() WHERE id = ?`,
        [row.id],
      );
      await audit(user, 'otp_failed', id, { purpose, reason: 'wrong_code' }, conn);
      const left = MAX_FAILURES - failures - 1;
      const message =
        left > 0
          ? `Wrong ${label} OTP. ${left} ${left === 1 ? 'try' : 'tries'} left.`
          : `Wrong ${label} OTP. Try again in ${LOCK_MINUTES} min.`;
      // Commit the failure count, then report it.
      return { error: new AppError(400, 'INVALID_CODE', message, { code: message }) };
    }

    const column = purpose === 'start' ? 'started_at' : 'ended_at';
    await conn.query(`UPDATE meeting_attendance SET ${column} = UTC_TIMESTAMP(), ${failuresCol} = 0 WHERE id = ?`, [
      row.id,
    ]);
    await audit(user, purpose === 'start' ? 'attend_start' : 'attend_end', id, { otp: 'verified' }, conn);
    return { ok: true };
  }).then(async (result) => {
    if (result.error) throw result.error;
    return service.getById(user, id);
  });
}

/* ---------------------------------------------------------------- end / extend (organiser) */

async function loadOwn(user, id) {
  const meeting = await service.getById(user, id);
  if (!service.isOrganiser(user, meeting)) throw AppError.forbidden('Only the organiser can do this');
  if (meeting.isCancelled) throw AppError.conflict('This meeting is cancelled');
  if (meeting.endedAt) throw AppError.conflict('This meeting has already been ended');
  return meeting;
}

/** The organiser ends the meeting now: attendees can enter the End OTP straight away. */
async function endMeeting(user, id) {
  const meeting = await loadOwn(user, id);
  if (!meeting.canEndMeeting) {
    throw AppError.conflict(
      Date.now() < new Date(meeting.startsAt).getTime()
        ? 'The meeting has not started yet'
        : 'This meeting can no longer be ended',
    );
  }
  await withTransaction(async (conn) => {
    const [res] = await conn.query(
      `UPDATE meetings SET ended_at = UTC_TIMESTAMP(), ended_by = ? WHERE id = ? AND ended_at IS NULL`,
      [user.id, id],
    );
    if (!res.affectedRows) throw AppError.conflict('This meeting has already been ended');
    await audit(user, 'end', id, { scheduledEnd: localDateTime(meeting.endsAt) }, conn);
  });
  return service.getById(user, id);
}

/** The organiser moves the end time later (the End OTP window moves with it). */
async function extend(user, id, { endsAt }) {
  const meeting = await loadOwn(user, id);
  if (!meeting.canExtend) {
    throw AppError.conflict(
      Date.now() < new Date(meeting.startsAt).getTime()
        ? 'Edit the meeting instead: it has not started yet'
        : 'This meeting can no longer be extended',
    );
  }
  const newEnd = Date.parse(`${endsAt.replace(' ', 'T')}Z`);
  const fail = (message) => AppError.badRequest(message, { endsAt: message });
  if (newEnd <= new Date(meeting.endsAt).getTime()) throw fail('Pick a time after the current end');
  if (newEnd <= Date.now()) throw fail('Pick a time in the future');
  if (newEnd - new Date(meeting.startsAt).getTime() > 24 * 3600 * 1000) {
    throw fail('A meeting can last up to 24 hours');
  }
  await withTransaction(async (conn) => {
    const [res] = await conn.query(
      `UPDATE meetings
          SET original_ends_at = COALESCE(original_ends_at, ends_at), ends_at = ?, extended_at = UTC_TIMESTAMP(),
              extension_count = extension_count + 1
        WHERE id = ? AND ended_at IS NULL AND is_cancelled = 0`,
      [endsAt, id],
    );
    if (!res.affectedRows) throw AppError.conflict('This meeting can no longer be extended');
    await audit(
      user,
      'extend',
      id,
      { from: localDateTime(meeting.endsAt), to: localDateTime(`${endsAt.replace(' ', 'T')}Z`) },
      conn,
    );
  });
  return service.getById(user, id);
}

/* ---------------------------------------------------------------- attendance report */

const SIDE_SQL = `CASE u.role WHEN 'boys_hostel_manager' THEN 'male' WHEN 'girls_hostel_manager' THEN 'female'
                  WHEN 'warden' THEN u.gender ELSE u.hostel_gender END`;

/**
 * Everyone invited to the meeting (groups resolved now: students living in the hostel / floor / year, limited
 * to a warden organiser's assigned rooms; staff by role and side; named people), plus anyone who checked in,
 * with their attendance. The organiser is left out.
 */
async function attendance(user, id) {
  const meeting = await service.getById(user, id);
  if (!meeting.canSeeAttendance) throw AppError.forbidden('You cannot see the attendance of this meeting');
  const [rows] = await pool.query(
    `SELECT u.id AS userId, u.name, u.role, u.email,
            st.register_no AS registerNo, st.year, st.department,
            (SELECT CONCAT(h.name, ' · Room ', r.room_number)
               FROM allocations al JOIN rooms r ON r.id = al.room_id JOIN hostels h ON h.id = r.hostel_id
              WHERE al.student_id = st.id AND al.status = 'active' LIMIT 1) AS room,
            ma.started_at AS startedAt, ma.ended_at AS endedAt
       FROM meetings m
       JOIN users u ON u.organisation_id = m.organisation_id
       LEFT JOIN students st ON st.user_id = u.id
       LEFT JOIN meeting_attendance ma ON ma.meeting_id = m.id AND ma.user_id = u.id
      WHERE m.id = ? AND (m.created_by IS NULL OR u.id <> m.created_by)
        AND (ma.id IS NOT NULL OR (u.is_active = 1 AND EXISTS (
              SELECT 1 FROM meeting_audience a
               WHERE a.meeting_id = m.id AND (
                     (a.audience_type = 'user' AND a.user_id = u.id)
                  OR (a.audience_type = 'role' AND a.role = u.role AND (a.gender IS NULL OR a.gender = ${SIDE_SQL}))
                  OR (a.audience_type IN ('hostel', 'floor', 'year') AND u.role = 'student' AND EXISTS (
                        SELECT 1 FROM allocations al2 JOIN rooms r2 ON r2.id = al2.room_id
                         WHERE al2.student_id = st.id AND al2.status = 'active' AND r2.hostel_id = a.hostel_id
                           AND (a.audience_type <> 'floor' OR r2.floor = a.floor)
                           AND (a.audience_type <> 'year' OR st.year = a.year)
                           AND (m.organiser_role <> 'warden' OR ${wardenRoomMatchSql('r2', 'm.created_by')})))))))
      ORDER BY u.name`,
    [id],
  );
  const people = rows.map((r) => ({
    ...r,
    status: r.endedAt ? 'attended' : r.startedAt ? 'started_only' : 'not_attended',
  }));
  const attended = people.filter((p) => p.status === 'attended').length;
  const startedOnly = people.filter((p) => p.status === 'started_only').length;
  return {
    summary: { invited: people.length, attended, startedOnly, notAttended: people.length - attended },
    people,
  };
}

/* ---------------------------------------------------------------- photos */

/** Uploads 1–5 photos (replacing any earlier set). Warden / manager meetings go to Pending review. */
async function uploadPhotos(user, id, photos) {
  const meeting = await service.getById(user, id);
  if (!service.isOrganiser(user, meeting)) throw AppError.forbidden('Only the organiser can upload photos');
  if (!meeting.canUploadPhotos) {
    if (meeting.isCancelled) throw AppError.conflict('This meeting is cancelled');
    if (meeting.reviewStatus === 'approved' && meeting.requiresProof) {
      throw AppError.conflict('The photos are already approved');
    }
    throw AppError.conflict('Photos can be added once the meeting has started');
  }
  await withTransaction(async (conn) => {
    await conn.query('DELETE FROM meeting_photos WHERE meeting_id = ?', [id]);
    await conn.query(
      `INSERT INTO meeting_photos (organisation_id, meeting_id, file_name, mime_type, file_size, data, uploaded_by)
       VALUES ?`,
      [photos.map((p) => [user.organisationId, id, p.fileName, p.mimeType, p.fileSize, p.buffer, user.id])],
    );
    await conn.query(
      `UPDATE meetings SET photos_submitted_at = UTC_TIMESTAMP(),
              review_status = IF(requires_proof, 'pending', 'approved'),
              reviewed_by = IF(requires_proof, NULL, reviewed_by),
              reviewed_at = IF(requires_proof, NULL, reviewed_at),
              rejection_reason = NULL
        WHERE id = ?`,
      [id],
    );
    await audit(
      user,
      'photos_uploaded',
      id,
      { count: photos.length, files: photos.map((p) => ({ name: p.fileName, type: p.mimeType, bytes: p.fileSize })) },
      conn,
    );
  });
  return service.getById(user, id);
}

async function assertCanSeePhotos(user, id) {
  const meeting = await service.getById(user, id);
  const allowed = service.isOrganiser(user, meeting) || service.isReviewer(user, meeting) || user.role === 'org_admin';
  if (!allowed) throw AppError.forbidden('Only the organiser and reviewers can see these photos');
  return meeting;
}

async function listPhotos(user, id) {
  await assertCanSeePhotos(user, id);
  const [rows] = await pool.query(
    `SELECT id, file_name AS fileName, mime_type AS mimeType, file_size AS fileSize, created_at AS createdAt
       FROM meeting_photos WHERE meeting_id = ? ORDER BY id`,
    [id],
  );
  return rows;
}

async function getPhoto(user, id, photoId) {
  await assertCanSeePhotos(user, id);
  const [[row]] = await pool.query(
    'SELECT file_name AS fileName, mime_type AS mimeType, data FROM meeting_photos WHERE id = ? AND meeting_id = ?',
    [photoId, id],
  );
  if (!row) throw AppError.notFound('Photo not found');
  return row;
}

/* ---------------------------------------------------------------- review */

async function review(user, id, { decision, reason }) {
  const meeting = await service.getById(user, id);
  if (!service.isReviewer(user, meeting)) throw AppError.forbidden('You cannot review this meeting');
  if (meeting.reviewStatus !== 'pending') throw AppError.conflict('This meeting is not waiting for review');
  const status = decision === 'approve' ? 'approved' : 'rejected';
  await withTransaction(async (conn) => {
    const [res] = await conn.query(
      `UPDATE meetings SET review_status = ?, reviewed_by = ?, reviewed_at = UTC_TIMESTAMP(), rejection_reason = ?
        WHERE id = ? AND review_status = 'pending'`,
      [status, user.id, status === 'rejected' ? reason : null, id],
    );
    if (!res.affectedRows) throw AppError.conflict('This meeting is not waiting for review');
    await audit(user, decision === 'approve' ? 'approve' : 'reject', id, status === 'rejected' ? { reason } : {}, conn);
  });
  return service.getById(user, id);
}

module.exports = {
  getSettings,
  updateSettings,
  getCodes,
  attend,
  attendance,
  endMeeting,
  extend,
  uploadPhotos,
  listPhotos,
  getPhoto,
  review,
  MAX_FAILURES,
};
