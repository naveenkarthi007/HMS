const { pool, withTransaction } = require('../../config/db');
const AppError = require('../../utils/AppError');
const { getPagination, likeParam, Where } = require('../../utils/pagination');
const { MANAGER_GENDER, CARETAKER, roleSide, isRoleSideEnabled } = require('../../utils/roles');
const { organisationSwitches } = require('../../utils/roleSwitches');
const { logAudit } = require('../audit/service');
const { recipientsBefore } = require('../../live/events');
const { wardenRoomMatchSql } = require('../hostels/service');
const { codeColumns } = require('./codes');
const { STAFF_AUDIENCE_ROLES } = require('./validation');

/**
 * Meetings.
 *  - Org admin (or the super admin in platform view): invites hostel managers, wardens, mess managers, caretakers.
 *  - Hostel manager: invites wardens, mess managers and caretakers of their own side.
 *  - Warden: invites students living in the rooms assigned to them (warden_assignments): per hostel, floor, year,
 *    or named students. A warden's group only ever reaches students in that warden's assigned rooms.
 * Every meeting has a Start OTP and an End OTP set by the organiser; each invitee enters both to record attendance
 * (see attendance.js). Meetings run by wardens and hostel managers also need 1–5 photos, reviewed by the hostel
 * manager of the warden's side / the org admin / the super admin. Org admin meetings are approved automatically.
 * Everyone sees the meetings they organised or are invited to; org admins see every meeting of the organisation.
 * The organiser edits a meeting; the organiser or any org admin cancels it.
 */

const MANAGER_INVITES = ['warden', CARETAKER];
const SIDES = ['male', 'female'];
/** How early before the scheduled start attendees may enter the Start OTP. */
const START_EARLY_MS = 15 * 60 * 1000;
/** Scheduling a little in the past is allowed (the form's clock vs the server's). */
const GRACE_MS = 5 * 60 * 1000;

const ROLE_GROUP_LABELS = {
  boys_hostel_manager: 'Boys’ hostel manager',
  girls_hostel_manager: 'Girls’ hostel manager',
  warden: 'Wardens',
  mess_manager: 'Mess managers',
  caretaker: 'Caretakers',
};
const ROLE_LABELS = {
  org_admin: 'Org admin',
  boys_hostel_manager: 'Boys’ hostel manager',
  girls_hostel_manager: 'Girls’ hostel manager',
  warden: 'Warden',
  mess_manager: 'Mess manager',
  caretaker: 'Caretaker',
  student: 'Student',
};
const SIDE_LABELS = { male: 'boys’ hostels', female: 'girls’ hostels' };

function floorLabel(floor) {
  if (floor === 0) return 'Ground floor';
  if (floor < 0) return `Basement ${-floor}`;
  return `Floor ${floor}`;
}

/** What the user may schedule: { kind: 'admin' | 'manager' | 'warden', side } or null. */
function organiserScope(user) {
  if (user.role === 'org_admin') return { kind: 'admin', side: null };
  if (MANAGER_GENDER[user.role]) return { kind: 'manager', side: MANAGER_GENDER[user.role] };
  if (user.role === 'warden') return { kind: 'warden', side: user.gender || null };
  return null;
}

const FROM = `
    FROM meetings m
    JOIN organisations mo ON mo.id = m.organisation_id
    LEFT JOIN users o ON o.id = m.created_by
    LEFT JOIN users rv ON rv.id = m.reviewed_by`;

const SELECT = `
  SELECT m.id, m.title, m.agenda, m.location, m.starts_at AS startsAt, m.ends_at AS endsAt,
         m.is_cancelled AS isCancelled, m.cancelled_at AS cancelledAt,
         m.created_by AS createdBy, o.name AS organiserName, m.organiser_role AS organiserRole,
         m.created_at AS createdAt, m.updated_at AS updatedAt,
         (COALESCE(m.ended_at, m.ends_at) < UTC_TIMESTAMP()) AS isPast,
         m.ended_at AS endedAt, m.original_ends_at AS originalEndsAt, m.extended_at AS extendedAt,
         m.extension_count AS extensionCount,
         o.gender AS organiserGender, m.requires_proof AS requiresProof,
         m.review_status AS reviewStatus, m.photos_submitted_at AS photosSubmittedAt,
         m.reviewed_at AS reviewedAt, rv.name AS reviewedByName, m.rejection_reason AS rejectionReason,
         (SELECT COUNT(*) FROM meeting_photos p WHERE p.meeting_id = m.id) AS photoCount,
         (SELECT COUNT(*) FROM meeting_attendance a WHERE a.meeting_id = m.id AND a.started_at IS NOT NULL)
           AS startedCount,
         (SELECT COUNT(*) FROM meeting_attendance a WHERE a.meeting_id = m.id AND a.ended_at IS NOT NULL)
           AS attendedCount
  ${FROM}`;

/** Where a student lives (hostel, floor) and their year, used to match hostel / floor / year groups. */
async function studentContext(user) {
  const [rows] = await pool.query(
    `SELECT s.year, r.id AS room_id, r.hostel_id, r.floor
       FROM students s
       LEFT JOIN allocations a ON a.student_id = s.id AND a.status = 'active'
       LEFT JOIN rooms r ON r.id = a.room_id
      WHERE s.user_id = ?`,
    [user.id],
  );
  return rows[0] || {};
}

/** SQL (and params) true when the user is invited to meeting `m` (by a group or by name). */
async function invitedSql(user) {
  const match = ["(a.audience_type = 'user' AND a.user_id = ?)"];
  const params = [user.id];
  if (user.role === 'student') {
    const me = await studentContext(user);
    if (me.hostel_id) {
      // A warden's student groups reach only the rooms assigned to that warden.
      match.push(
        `((    (a.audience_type = 'hostel' AND a.hostel_id = ?)
            OR (a.audience_type = 'floor' AND a.hostel_id = ? AND a.floor = ?)
            OR (a.audience_type = 'year' AND a.hostel_id = ? AND a.year = ?))
          AND (m.organiser_role <> 'warden'
               OR EXISTS (SELECT 1 FROM rooms mr WHERE mr.id = ? AND ${wardenRoomMatchSql('mr', 'm.created_by')})))`,
      );
      params.push(me.hostel_id, me.hostel_id, me.floor, me.hostel_id, me.year, me.room_id);
    }
  } else {
    const side = roleSide(user);
    match.push("(a.audience_type = 'role' AND a.role = ? AND (a.gender IS NULL OR a.gender = ?))");
    params.push(user.role, side || '');
  }
  return {
    sql: `EXISTS (SELECT 1 FROM meeting_audience a WHERE a.meeting_id = m.id AND (${match.join(' OR ')}))`,
    params,
  };
}

/**
 * Meetings the user may see: organised or invited; org admins see all of the organisation; hostel managers also
 * see their side's warden meetings (which they review).
 */
async function visibilityWhere(user) {
  const where = new Where().add('m.organisation_id = ?', user.organisationId);
  if (user.role === 'org_admin') return where;
  // Students never see cancelled meetings.
  if (user.role === 'student') where.add('m.is_cancelled = 0');
  const invited = await invitedSql(user);
  const clauses = ['m.created_by = ?', invited.sql];
  const params = [user.id, ...invited.params];
  if (MANAGER_GENDER[user.role]) {
    clauses.push("(m.organiser_role = 'warden' AND o.gender = ?)");
    params.push(MANAGER_GENDER[user.role]);
  }
  where.add(`(${clauses.join(' OR ')})`, ...params);
  return where;
}

function audienceLabel(a) {
  switch (a.type) {
    case 'role': {
      const group = ROLE_GROUP_LABELS[a.role] || a.role;
      return a.gender && !MANAGER_GENDER[a.role] ? `${group} (${SIDE_LABELS[a.gender]})` : group;
    }
    case 'hostel':
      return `${a.hostelName} · all students`;
    case 'floor':
      return `${a.hostelName} · ${floorLabel(a.floor)}`;
    case 'year':
      return `${a.hostelName} · year ${a.year}`;
    default:
      return a.userName ? `${a.userName} (${ROLE_LABELS[a.userRole] || a.userRole})` : 'Removed user';
  }
}

async function loadAudience(meetingIds) {
  if (!meetingIds.length) return new Map();
  const [rows] = await pool.query(
    `SELECT a.meeting_id AS meetingId, a.audience_type AS type, a.role, a.gender, a.hostel_id AS hostelId,
            h.name AS hostelName, a.floor, a.year, a.user_id AS userId, u.name AS userName, u.role AS userRole
       FROM meeting_audience a
       LEFT JOIN hostels h ON h.id = a.hostel_id
       LEFT JOIN users u ON u.id = a.user_id
      WHERE a.meeting_id IN (?)
      ORDER BY a.id`,
    [meetingIds],
  );
  const byMeeting = new Map();
  for (const row of rows) {
    const { meetingId, ...entry } = row;
    if (!byMeeting.has(meetingId)) byMeeting.set(meetingId, []);
    byMeeting.get(meetingId).push({ ...entry, label: audienceLabel(entry) });
  }
  return byMeeting;
}

/** "Wardens (boys’ hostels), Caretakers + 3 people" — individual names only for those who manage the meeting. */
function summarise(entries, showNames) {
  const groups = entries.filter((e) => e.type !== 'user').map((e) => e.label);
  const people = entries.filter((e) => e.type === 'user');
  if (showNames) return [...groups, ...people.map((e) => e.label)].join(', ');
  if (people.length) groups.push(`${people.length} ${people.length === 1 ? 'person' : 'people'}`);
  return groups.join(', ');
}

const isOrganiser = (user, meeting) => meeting.createdBy !== null && Number(meeting.createdBy) === user.id;

/** Reviewers: org admins (and the super admin in platform view) for every proof meeting; the hostel manager of a
 *  warden's side for that warden's meetings. Nobody reviews their own meeting. */
function isReviewer(user, meeting) {
  if (!meeting.requiresProof || isOrganiser(user, meeting)) return false;
  if (user.role === 'org_admin') return true;
  return meeting.organiserRole === 'warden' && MANAGER_GENDER[user.role] === meeting.organiserGender;
}

/** The organisation's code timings (minutes). */
async function meetingSettings(organisationId, conn = pool) {
  const [[row]] = await conn.query(
    `SELECT meeting_start_otp_minutes AS startCodeMinutes, meeting_end_otp_before_minutes AS endBeforeMinutes,
            meeting_end_otp_after_minutes AS endAfterMinutes
       FROM organisations WHERE id = ?`,
    [organisationId],
  );
  return row || { startCodeMinutes: 10, endBeforeMinutes: 5, endAfterMinutes: 15 };
}

/**
 * Where a meeting stands, and when attendees may enter its Start / End OTP.
 * Start OTP: 15 min before the start until N min after it (never after the organiser ends the meeting).
 * End OTP: B min before the (possibly extended) end until A min after it; if the organiser ends the meeting early,
 * from that moment until A min after it.
 */
function meetingState(meeting, settings, now = Date.now()) {
  const start = new Date(meeting.startsAt).getTime();
  const end = new Date(meeting.endsAt).getTime();
  const endedAt = meeting.endedAt ? new Date(meeting.endedAt).getTime() : null;
  const after = settings.endAfterMinutes * 60000;
  const startWindow = { from: start - START_EARLY_MS, until: start + settings.startCodeMinutes * 60000 };
  if (endedAt) startWindow.until = Math.min(startWindow.until, endedAt);
  const endWindow = endedAt
    ? { from: endedAt, until: endedAt + after }
    : { from: end - settings.endBeforeMinutes * 60000, until: end + after };
  const finished = Boolean(endedAt) || now > end;
  const reviewed = meeting.requiresProof && ['pending', 'approved', 'rejected'].includes(meeting.reviewStatus);
  let stage;
  if (meeting.isCancelled) stage = 'cancelled';
  else if (reviewed) stage = meeting.reviewStatus;
  else if (now < start) stage = 'scheduled';
  else if (!finished) stage = 'in_progress';
  else stage = meeting.requiresProof ? 'awaiting_photos' : 'ended';
  const inside = (w) => now >= w.from && now <= w.until;
  const asDates = (w) => ({ from: new Date(w.from), until: new Date(w.until) });
  // The organiser may end or extend once the meeting has started, until the End OTP window would close.
  const running = !meeting.isCancelled && !endedAt && now >= start && now <= end + after;
  return {
    stage,
    started: now >= start,
    finished,
    startWindow: asDates(startWindow),
    endWindow: asDates(endWindow),
    startOpen: inside(startWindow),
    endOpen: inside(endWindow),
    canEndOrExtend: running,
  };
}

/** What a student sees: no review / cancellation workflow, only whether the meeting was verified. */
function studentStage(row, state) {
  if (state.finished) return row.reviewStatus === 'approved' ? 'verified' : 'completed';
  return state.stage === 'in_progress' ? 'in_progress' : 'scheduled';
}
const STUDENT_HIDDEN = [
  'reviewStatus',
  'reviewedAt',
  'reviewedByName',
  'rejectionReason',
  'photoCount',
  'photosSubmittedAt',
  'requiresProof',
  'startedCount',
  'attendedCount',
  'isCancelled',
  'cancelledAt',
];

/** Of the given meetings, the ids the user is invited to. */
async function invitedIds(user, meetingIds) {
  if (!meetingIds.length || user.role === 'org_admin') return new Set();
  const invited = await invitedSql(user);
  const [rows] = await pool.query(`SELECT m.id FROM meetings m WHERE m.id IN (?) AND ${invited.sql}`, [
    meetingIds,
    ...invited.params,
  ]);
  return new Set(rows.map((r) => r.id));
}

/** The user's own check-ins for the given meetings: Map(meetingId → { startedAt, endedAt }). */
async function myAttendance(user, meetingIds) {
  if (!meetingIds.length) return new Map();
  const [rows] = await pool.query(
    `SELECT meeting_id AS meetingId, started_at AS startedAt, ended_at AS endedAt
       FROM meeting_attendance WHERE user_id = ? AND meeting_id IN (?)`,
    [user.id, meetingIds],
  );
  return new Map(rows.map((r) => [r.meetingId, { startedAt: r.startedAt, endedAt: r.endedAt }]));
}

const PHOTO_STATUSES = ['not_submitted', 'pending', 'rejected'];

async function withAudience(user, rows) {
  const ids = rows.map((r) => r.id);
  const audience = await loadAudience(ids);
  const settings = rows.length ? await meetingSettings(user.organisationId) : null;
  const invited = await invitedIds(user, ids);
  const mine = await myAttendance(user, [...invited]);
  return rows.map((raw) => {
    const row = {
      ...raw,
      isCancelled: Boolean(raw.isCancelled),
      isPast: Boolean(raw.isPast),
      requiresProof: Boolean(raw.requiresProof),
      photoCount: Number(raw.photoCount),
      startedCount: Number(raw.startedCount),
      attendedCount: Number(raw.attendedCount),
    };
    const entries = audience.get(row.id) || [];
    const organiser = isOrganiser(user, row);
    const reviewer = isReviewer(user, row);
    const manage = organiser || user.role === 'org_admin';
    const state = meetingState(row, settings);
    const live = !row.isCancelled;
    const untouched = live && !row.isPast && row.startedCount === 0;
    const isInvitee = invited.has(row.id) && !organiser;
    const me = mine.get(row.id) || { startedAt: null, endedAt: null };
    const rest = { ...row };
    delete rest.organiserGender;
    const out = {
      ...rest,
      organiserRoleLabel: ROLE_LABELS[row.organiserRole] || row.organiserRole,
      stage: state.stage,
      startWindow: state.startWindow,
      endWindow: state.endWindow,
      canEdit: organiser && untouched && !row.endedAt,
      canCancel: manage && untouched && !row.endedAt,
      canEndMeeting: organiser && state.canEndOrExtend,
      canExtend: organiser && state.canEndOrExtend,
      canSeeCodes: organiser && live,
      canSeeAttendance: organiser || reviewer || user.role === 'org_admin',
      canUploadPhotos:
        organiser && live && state.started && (!row.requiresProof || PHOTO_STATUSES.includes(row.reviewStatus)),
      canReview: row.reviewStatus === 'pending' && reviewer,
      canSeePhotos: row.photoCount > 0 && (manage || reviewer),
      isInvitee,
      myAttendance: isInvitee ? me : null,
      canAttendStart: isInvitee && live && !me.startedAt && state.startOpen,
      canAttendEnd: isInvitee && live && Boolean(me.startedAt) && !me.endedAt && state.endOpen,
      audience: manage ? entries : entries.filter((e) => e.type !== 'user'),
      audienceSummary: summarise(entries, manage),
    };
    // Kept for the reviewer check in attendance.js, but never sent to the client.
    Object.defineProperty(out, 'organiserGender', { value: row.organiserGender, enumerable: false });
    if (user.role === 'student') {
      out.stage = studentStage(row, state);
      for (const key of STUDENT_HIDDEN) delete out[key];
    }
    return out;
  });
}

async function list(user, query) {
  const pagination = getPagination(query);
  const where = await visibilityWhere(user);
  if (query.search) {
    const like = likeParam(query.search);
    where.add('(m.title LIKE ? OR m.location LIKE ? OR m.agenda LIKE ?)', like, like, like);
  }
  let order = 'm.starts_at DESC';
  // A meeting stays "upcoming" until its End OTP window closes, so attendees can still finish it.
  const closes = 'DATE_ADD(COALESCE(m.ended_at, m.ends_at), INTERVAL mo.meeting_end_otp_after_minutes MINUTE)';
  if (query.when === 'upcoming') {
    where.add(`${closes} >= UTC_TIMESTAMP()`);
    order = 'm.starts_at ASC';
  } else if (query.when === 'past') {
    where.add(`${closes} < UTC_TIMESTAMP()`);
  } else if (query.when === 'review') {
    // Pending proof this user may review: org admins all; hostel managers their side's wardens.
    where.add("m.review_status = 'pending'").add('(m.created_by IS NULL OR m.created_by <> ?)', user.id);
    if (MANAGER_GENDER[user.role]) where.add("m.organiser_role = 'warden' AND o.gender = ?", MANAGER_GENDER[user.role]);
    else if (user.role !== 'org_admin') where.add('1 = 0');
    order = 'm.photos_submitted_at ASC';
  }

  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total ${FROM} ${where.toSql()}`, where.params);
  const [rows] = await pool.query(`${SELECT} ${where.toSql()} ORDER BY ${order}, m.id DESC LIMIT ? OFFSET ?`, [
    ...where.params,
    pagination.limit,
    pagination.offset,
  ]);
  return { rows: await withAudience(user, rows), total, pagination };
}

async function getById(user, id) {
  const where = (await visibilityWhere(user)).add('m.id = ?', id);
  const [rows] = await pool.query(`${SELECT} ${where.toSql()}`, where.params);
  if (!rows[0]) throw AppError.notFound('Meeting not found');
  return (await withAudience(user, rows))[0];
}

/* ---------------------------------------------------------------- who an organiser may invite */

/** Which of these records the user may see (same scope as the list); used by live updates. */
async function visibleIds(user, ids) {
  const where = (await visibilityWhere(user)).add('m.id IN (?)', ids);
  const [rows] = await pool.query(`SELECT m.id ${FROM} ${where.toSql()}`, where.params);
  return rows.map((r) => r.id);
}

function refuse(message) {
  return AppError.badRequest(message, { audience: message });
}

async function wardenHostels(user) {
  const [rows] = await pool.query(
    `SELECT DISTINCT h.id, h.name, h.gender
       FROM warden_assignments wa JOIN hostels h ON h.id = wa.hostel_id
      WHERE wa.user_id = ? AND h.organisation_id = ?
      ORDER BY h.name`,
    [user.id, user.organisationId],
  );
  return rows;
}

/** Staff group roles the organiser may invite, each with the sides switched on: [{ role, sides }]. */
async function invitableRoles(user, scope) {
  const switches = await organisationSwitches(user.organisationId);
  const roles = scope.kind === 'admin' ? STAFF_AUDIENCE_ROLES : scope.kind === 'manager' ? MANAGER_INVITES : [];
  return roles
    .map((role) => {
      const possible = MANAGER_GENDER[role] ? [MANAGER_GENDER[role]] : scope.side ? [scope.side] : SIDES;
      return { role, sides: possible.filter((side) => isRoleSideEnabled(switches, role, side)) };
    })
    .filter((r) => r.sides.length);
}

/** SQL (and params) limiting `u` to the people this organiser may invite one by one. */
function inviteeFilter(user, scope) {
  if (scope.kind === 'warden') {
    return {
      sql: `u.role = 'student' AND EXISTS (
              SELECT 1 FROM students s
                JOIN allocations al ON al.student_id = s.id AND al.status = 'active'
                JOIN rooms ar ON ar.id = al.room_id
               WHERE s.user_id = u.id AND ${wardenRoomMatchSql('ar')})`,
      params: [user.id],
    };
  }
  if (scope.kind === 'manager') {
    return {
      sql: `((u.role = 'warden' AND u.gender = ?) OR (u.role = ? AND u.hostel_gender = ?))`,
      params: [scope.side, CARETAKER, scope.side],
    };
  }
  return { sql: 'u.role IN (?)', params: [STAFF_AUDIENCE_ROLES] };
}

/** Checks every audience entry against the organiser's scope; returns rows ready to insert. */
async function resolveAudience(user, scope, entries) {
  const seen = new Set();
  const unique = entries.filter((e) => {
    const key = JSON.stringify([e.type, e.role, e.gender, e.hostelId, e.floor, e.year, e.userId]);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const rows = [];

  const roleEntries = unique.filter((e) => e.type === 'role');
  if (roleEntries.length) {
    if (scope.kind === 'warden') throw refuse('Wardens invite students: choose hostels, floors, years or students');
    const allowed = await invitableRoles(user, scope);
    for (const e of roleEntries) {
      const option = allowed.find((r) => r.role === e.role);
      if (!option) throw refuse(`You cannot invite ${ROLE_GROUP_LABELS[e.role].toLowerCase()}`);
      let side = MANAGER_GENDER[e.role] || e.gender || null;
      if (scope.kind === 'manager') {
        if (side && side !== scope.side) throw refuse(`You can only invite staff of the ${SIDE_LABELS[scope.side]}`);
        side = scope.side;
      }
      if (side && !option.sides.includes(side)) {
        throw refuse(`${ROLE_GROUP_LABELS[e.role]} are not enabled for the ${SIDE_LABELS[side]}`);
      }
      rows.push({ audience_type: 'role', role: e.role, gender: MANAGER_GENDER[e.role] ? null : side });
    }
  }

  const studentEntries = unique.filter((e) => ['hostel', 'floor', 'year'].includes(e.type));
  if (studentEntries.length) {
    if (scope.kind !== 'warden') throw refuse('Only wardens invite students; choose staff groups or people');
    const hostels = new Set((await wardenHostels(user)).map((h) => h.id));
    for (const e of studentEntries) {
      if (!hostels.has(e.hostelId)) throw refuse('Choose one of your hostels');
      if (e.type === 'floor') {
        const [[room]] = await pool.query(
          `SELECT 1 AS ok FROM rooms r WHERE r.hostel_id = ? AND r.floor = ? AND ${wardenRoomMatchSql('r')} LIMIT 1`,
          [e.hostelId, e.floor, user.id],
        );
        if (!room) throw refuse(`You have no assigned rooms on ${floorLabel(e.floor).toLowerCase()}`);
      }
      rows.push({
        audience_type: e.type,
        hostel_id: e.hostelId,
        floor: e.type === 'floor' ? e.floor : null,
        year: e.type === 'year' ? e.year : null,
      });
    }
  }

  const userIds = unique.filter((e) => e.type === 'user').map((e) => e.userId);
  if (userIds.length) {
    const filter = inviteeFilter(user, scope);
    const [found] = await pool.query(
      `SELECT u.id FROM users u
        WHERE u.id IN (?) AND u.organisation_id = ? AND u.is_active = 1 AND u.id <> ? AND ${filter.sql}`,
      [userIds, user.organisationId, user.id, ...filter.params],
    );
    if (found.length !== userIds.length) throw refuse('Some of the people chosen cannot be invited by you');
    for (const id of userIds) rows.push({ audience_type: 'user', user_id: id });
  }

  if (!rows.length) throw refuse('Choose who is invited');
  return rows;
}

/* ---------------------------------------------------------------- writes */

function assertOrganiser(user) {
  const scope = organiserScope(user);
  if (!scope) throw AppError.forbidden('You cannot schedule meetings');
  return scope;
}

function assertNotPast(startsAt) {
  if (Date.parse(`${startsAt.replace(' ', 'T')}Z`) < Date.now() - GRACE_MS) {
    throw AppError.badRequest('The meeting must start in the future', { startsAt: 'Pick a time in the future' });
  }
}

async function saveAudience(conn, organisationId, meetingId, rows) {
  await conn.query('DELETE FROM meeting_audience WHERE meeting_id = ?', [meetingId]);
  await conn.query(
    `INSERT INTO meeting_audience (organisation_id, meeting_id, audience_type, role, gender, hostel_id, floor, year, user_id)
     VALUES ?`,
    [
      rows.map((r) => [
        organisationId,
        meetingId,
        r.audience_type,
        r.role ?? null,
        r.gender ?? null,
        r.hostel_id ?? null,
        r.floor ?? null,
        r.year ?? null,
        r.user_id ?? null,
      ]),
    ],
  );
}

/** Stores the organiser's Start / End OTPs (encrypted + HMAC; never logged). */
async function saveCodes(conn, meetingId, body) {
  const cols = codeColumns(meetingId, body.startCode, body.endCode);
  await conn.query(
    `UPDATE meetings SET start_code_encrypted = ?, start_code_hmac = ?, end_code_encrypted = ?, end_code_hmac = ?
      WHERE id = ?`,
    [cols.start_code_encrypted, cols.start_code_hmac, cols.end_code_encrypted, cols.end_code_hmac, meetingId],
  );
}

async function create(user, body) {
  const scope = assertOrganiser(user);
  assertNotPast(body.startsAt);
  const audience = await resolveAudience(user, scope, body.audience);
  const id = await withTransaction(async (conn) => {
    const [result] = await conn.query(
      `INSERT INTO meetings (organisation_id, title, agenda, location, starts_at, ends_at, created_by, organiser_role,
                             requires_proof, review_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        user.organisationId,
        body.title,
        body.agenda ?? null,
        body.location ?? null,
        body.startsAt,
        body.endsAt,
        user.id,
        user.role,
        scope.kind !== 'admin',
        // Org admin meetings need no photo review: approved from the start.
        scope.kind === 'admin' ? 'approved' : 'not_submitted',
      ],
    );
    await saveCodes(conn, result.insertId, body);
    await saveAudience(conn, user.organisationId, result.insertId, audience);
    await logAudit(
      {
        organisationId: user.organisationId,
        userId: user.id,
        action: 'create',
        entity: 'meetings',
        entityId: result.insertId,
        meta: { title: body.title, startsAt: body.startsAt, invited: audience.length },
      },
      conn,
    );
    return result.insertId;
  });
  return getById(user, id);
}

/** The meeting, if this user may edit (or cancel) it and it is still open. */
async function loadForChange(user, id, action) {
  const meeting = await getById(user, id);
  // Who may (state is checked next, so a cancelled / started / past meeting gets 409, not 403).
  const organiser = isOrganiser(user, meeting);
  if (!(action === 'cancel' ? organiser || user.role === 'org_admin' : organiser)) {
    throw AppError.forbidden(`Only the organiser can ${action} this meeting`);
  }
  if (meeting.isCancelled) throw AppError.conflict('This meeting is cancelled');
  if (meeting.startedCount > 0) throw AppError.conflict('People have already checked in to this meeting');
  if (meeting.isPast) throw AppError.conflict('This meeting has already ended');
  return meeting;
}

const sqlDateTime = (d) => new Date(d).toISOString().slice(0, 19).replace('T', ' ');

async function update(user, id, body) {
  const meeting = await loadForChange(user, id, 'edit');
  const scope = assertOrganiser(user);
  if (body.startsAt !== sqlDateTime(meeting.startsAt)) assertNotPast(body.startsAt);
  const audience = await resolveAudience(user, scope, body.audience);
  const previous = await recipientsBefore(user.organisationId, 'meeting', id);
  await withTransaction(async (conn) => {
    await conn.query(
      `UPDATE meetings SET title = ?, agenda = ?, location = ?, starts_at = ?, ends_at = ?
        WHERE id = ? AND organisation_id = ?`,
      [body.title, body.agenda ?? null, body.location ?? null, body.startsAt, body.endsAt, id, user.organisationId],
    );
    await saveCodes(conn, id, body);
    await saveAudience(conn, user.organisationId, id, audience);
    await logAudit(
      {
        organisationId: user.organisationId,
        userId: user.id,
        action: 'update',
        entity: 'meetings',
        entityId: id,
        live: { previous },
      },
      conn,
    );
  });
  return getById(user, id);
}

async function cancel(user, id) {
  await loadForChange(user, id, 'cancel');
  const previous = await recipientsBefore(user.organisationId, 'meeting', id);
  await pool.query(
    'UPDATE meetings SET is_cancelled = 1, cancelled_at = UTC_TIMESTAMP() WHERE id = ? AND organisation_id = ?',
    [id, user.organisationId],
  );
  await logAudit({
    organisationId: user.organisationId,
    userId: user.id,
    action: 'cancel',
    entity: 'meetings',
    entityId: id,
    live: { previous },
  });
  return getById(user, id);
}

/* ---------------------------------------------------------------- form helpers */

/** What the schedule form offers this user. */
async function options(user) {
  const scope = organiserScope(user);
  if (!scope) return { canSchedule: false, kind: null, roles: [], hostels: [] };
  const roles = (await invitableRoles(user, scope)).map((r) => ({ ...r, label: ROLE_GROUP_LABELS[r.role] }));
  let hostels = [];
  if (scope.kind === 'warden') {
    hostels = await wardenHostels(user);
    if (hostels.length) {
      // Only floors holding rooms assigned to this warden.
      const [floors] = await pool.query(
        `SELECT DISTINCT r.hostel_id AS hostelId, r.floor FROM rooms r
          WHERE r.hostel_id IN (?) AND ${wardenRoomMatchSql('r')} ORDER BY r.floor`,
        [hostels.map((h) => h.id), user.id],
      );
      hostels = hostels.map((h) => ({
        ...h,
        floors: floors.filter((f) => f.hostelId === h.id).map((f) => ({ value: f.floor, label: floorLabel(f.floor) })),
      }));
    }
  }
  return { canSchedule: true, kind: scope.kind, side: scope.side, roles, hostels, years: [1, 2, 3, 4, 5] };
}

/** People this organiser may invite one by one, matching `search`. */
async function invitees(user, { search, limit = 20 }) {
  const scope = assertOrganiser(user);
  const filter = inviteeFilter(user, scope);
  const where = new Where()
    .add('u.organisation_id = ?', user.organisationId)
    .add('u.is_active = 1')
    .add('u.id <> ?', user.id)
    .add(filter.sql, ...filter.params);
  if (search) {
    const like = likeParam(search);
    where.add('(u.name LIKE ? OR u.email LIKE ? OR s.register_no LIKE ?)', like, like, like);
  }
  const [rows] = await pool.query(
    `SELECT u.id, u.name, u.email, u.role, u.gender, u.hostel_gender AS hostelGender,
            s.register_no AS registerNo, s.year, h.name AS hostelName, r.room_number AS roomNumber
       FROM users u
       LEFT JOIN students s ON s.user_id = u.id
       LEFT JOIN allocations al ON al.student_id = s.id AND al.status = 'active'
       LEFT JOIN rooms r ON r.id = al.room_id
       LEFT JOIN hostels h ON h.id = r.hostel_id
      ${where.toSql()}
      ORDER BY u.name
      LIMIT ?`,
    [...where.params, limit],
  );
  return rows.map((r) => {
    const side = roleSide({ role: r.role, gender: r.gender, hostel_gender: r.hostelGender });
    const detail =
      r.role === 'student'
        ? [r.registerNo, r.hostelName && `${r.hostelName} ${r.roomNumber || ''}`.trim(), r.year && `Year ${r.year}`]
        : [ROLE_LABELS[r.role], side && SIDE_LABELS[side]];
    return {
      id: r.id,
      name: r.name,
      email: r.email,
      role: r.role,
      roleLabel: ROLE_LABELS[r.role] || r.role,
      detail: detail.filter(Boolean).join(' · '),
    };
  });
}

module.exports = {
  list,
  getById,
  visibleIds,
  create,
  update,
  cancel,
  options,
  invitees,
  meetingSettings,
  meetingState,
  invitedIds,
  isOrganiser,
  isReviewer,
  SELECT,
};
