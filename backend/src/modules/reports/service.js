/**
 * Reports: one person's full record, for the org admin (and the super admin inside an organisation) and the
 * boys' / girls' hostel managers (their own side only, and not other managers).
 *
 * A report is a list of sections `{ key, title, columns: [{ header, label, value }], rows }`, the same shape the
 * exporter takes, so the page and the Excel / PDF files show the same thing.
 */
const { pool } = require('../../config/db');
const AppError = require('../../utils/AppError');
const { getPagination, Where } = require('../../utils/pagination');
const { MANAGER_GENDER, MANAGER_ROLES, CARETAKER, MESS_MANAGER } = require('../../utils/roles');
const { decryptFields, searchClause, STUDENT_CONTACT_FIELDS } = require('../../utils/personalData');
const { fmt } = require('../../utils/exporter');
const meetings = require('../meetings/service');
const { fetchAssignmentsMap, formatAssignmentSummary } = require('../wardens/service');
const { fetchCaretakerAssignments, formatCaretakerSummary } = require('../support-staff/service');

const ROLE_LABELS = {
  student: 'Student',
  warden: 'Warden',
  caretaker: 'Caretaker',
  mess_manager: 'Mess manager',
  boys_hostel_manager: "Boys' hostel manager",
  girls_hostel_manager: "Girls' hostel manager",
};
const SIDE_LABELS = { male: 'Boys', female: 'Girls' };

/** Roles whose people a user may report on. */
function reportableRoles(user) {
  const base = ['student', 'warden', CARETAKER, MESS_MANAGER];
  return MANAGER_GENDER[user.role] ? base : [...base, ...MANAGER_ROLES];
}

/** The people `user` may report on (organisation, role, and the manager's side). */
function peopleScope(user, where = new Where()) {
  where.add('u.organisation_id = ?', user.organisationId);
  where.add('u.role IN (?)', reportableRoles(user));
  const side = MANAGER_GENDER[user.role];
  if (side) {
    where.add(
      `((u.role IN ('student', 'warden') AND u.gender = ?) OR (u.role IN (?, ?) AND u.hostel_gender = ?))`,
      side,
      CARETAKER,
      MESS_MANAGER,
      side,
    );
  }
  return where;
}

const PEOPLE_FROM = `
    FROM users u
    LEFT JOIN students s ON s.user_id = u.id
    LEFT JOIN allocations a ON a.student_id = s.id AND a.status = 'active'
    LEFT JOIN rooms r ON r.id = a.room_id
    LEFT JOIN hostels h ON h.id = r.hostel_id`;

/** People to pick from: search by name, email or roll number; filter by role. */
async function listPeople(user, query) {
  const pagination = getPagination(query);
  const where = peopleScope(user);
  if (query.role) where.add('u.role = ?', query.role);
  // Hostel side: students and wardens by gender, support staff by their side, managers by their role.
  if (query.gender) {
    where.add(
      `((u.role IN ('student', 'warden') AND u.gender = ?) OR (u.role IN (?, ?) AND u.hostel_gender = ?) OR u.role = ?)`,
      query.gender,
      CARETAKER,
      MESS_MANAGER,
      query.gender,
      Object.keys(MANAGER_GENDER).find((r) => MANAGER_GENDER[r] === query.gender),
    );
  }
  if (query.search) {
    const search = searchClause(query.search, ['u.name', 'u.email', 's.register_no']);
    where.add(search.sql, ...search.params);
  }
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total ${PEOPLE_FROM} ${where.toSql()}`, where.params);
  const [rows] = await pool.query(
    `SELECT u.id, u.name, u.email, u.role, u.gender, u.hostel_gender AS hostelGender, u.is_active AS isActive,
            s.register_no AS registerNo, s.department, s.year,
            h.name AS hostelName, r.room_number AS roomNumber
     ${PEOPLE_FROM} ${where.toSql()}
     ORDER BY u.name ASC, u.id ASC LIMIT ? OFFSET ?`,
    [...where.params, pagination.limit, pagination.offset],
  );
  return {
    rows: rows.map((r) => ({ ...r, isActive: Boolean(r.isActive), roleLabel: ROLE_LABELS[r.role] || r.role })),
    total,
    pagination,
  };
}

const col = (header, label, value) => ({ header, label, value: value || ((row) => row[header]) });
const section = (key, title, columns, rows, extra = {}) => ({ key, title, columns, rows, ...extra });
/** A two-column "Field / Value" section from `[label, value]` pairs. */
const details = (key, title, pairs, extra = {}) =>
  section(
    key,
    title,
    [col('field', 'Field'), col('value', 'Value')],
    pairs.filter(([, v]) => v !== undefined).map(([field, value]) => ({ field, value: value ?? '' })),
    { summary: true, ...extra },
  );

async function loadPerson(user, id) {
  const where = peopleScope(user).add('u.id = ?', id);
  const [[row]] = await pool.query(
    `SELECT u.id, u.name, u.email, u.phone, u.role, u.gender, u.hostel_gender AS hostelGender,
            u.is_active AS isActive, u.last_login_at AS lastLoginAt, u.created_at AS createdAt,
            u.organisation_id AS organisationId,
            s.id AS studentId, s.register_no AS registerNo, s.department, s.year, s.date_of_birth AS dateOfBirth,
            s.guardian_name AS guardianName, s.guardian_phone AS guardianPhone, s.address,
            a.start_date AS allocatedOn, r.room_number AS roomNumber, r.floor, h.name AS hostelName
     ${PEOPLE_FROM} ${where.toSql()}`,
    where.params,
  );
  if (!row) throw new AppError(404, 'NOT_FOUND', 'Person not found');
  return decryptFields(row, STUDENT_CONTACT_FIELDS);
}

/** Meetings the person was invited to (with their OTP check-ins) and, for staff, the ones they organised. */
async function meetingSections(person) {
  const asUser = {
    id: person.id,
    role: person.role,
    gender: person.gender,
    hostelGender: person.hostelGender,
    organisationId: person.organisationId,
  };
  const { rows } = await meetings.list(asUser, { exportAll: true });
  const when = (m) => `${fmt.dateTime(m.startsAt)} – ${fmt.dateTime(m.endsAt).slice(11)}`;
  const invited = rows.filter((m) => m.isInvitee);
  const attendance = (m) => {
    if (m.isCancelled) return 'Cancelled';
    const me = m.myAttendance || {};
    if (me.endedAt) return 'Attended';
    if (me.startedAt) return 'Started only';
    return m.isPast ? 'Not attended' : 'Upcoming';
  };
  const out = [
    section(
      'meetings',
      'Meetings invited to',
      [
        col('title', 'Meeting'),
        col('when', 'When', when),
        col('organiser', 'Organiser', (m) => m.organiserName),
        col('start_otp', 'Start OTP', (m) => fmt.dateTime(m.myAttendance?.startedAt)),
        col('end_otp', 'End OTP', (m) => fmt.dateTime(m.myAttendance?.endedAt)),
        col('attendance', 'Attendance', attendance),
      ],
      invited,
    ),
  ];
  if (person.role !== 'student') {
    const organised = rows.filter((m) => m.createdBy === person.id);
    out.push(
      section(
        'organised',
        'Meetings organised',
        [
          col('title', 'Meeting'),
          col('when', 'When', when),
          col('status', 'Status', (m) => (m.isCancelled ? 'Cancelled' : m.isPast ? 'Held' : 'Upcoming')),
          col('attended', 'Attended', (m) => m.attendedCount),
          col('verification', 'Verification', (m) => (m.requiresProof ? m.reviewStatus : 'not needed')),
        ],
        organised,
      ),
    );
  }
  return out;
}

async function studentSections(p) {
  const sid = p.studentId;
  const [[allocations], [attendance], [leaves], [outings], [complaints]] = await Promise.all([
    pool.query(
      `SELECT a.start_date AS startDate, a.end_date AS endDate, a.status, h.name AS hostel, r.room_number AS room, r.floor
         FROM allocations a JOIN rooms r ON r.id = a.room_id JOIN hostels h ON h.id = r.hostel_id
        WHERE a.student_id = ? ORDER BY a.start_date DESC, a.id DESC`,
      [sid],
    ),
    pool.query(
      `SELECT at.date, at.status, h.name AS hostel FROM attendance at JOIN hostels h ON h.id = at.hostel_id
        WHERE at.student_id = ? ORDER BY at.date DESC`,
      [sid],
    ),
    pool.query(
      `SELECT from_date AS fromDate, to_date AS toDate, reason, status, review_note AS reviewNote, created_at AS createdAt
         FROM leave_requests WHERE student_id = ? ORDER BY from_date DESC, id DESC`,
      [sid],
    ),
    pool.query(
      `SELECT destination, reason, out_at AS outAt, expected_return_at AS expectedReturnAt, status,
              checked_out_at AS checkedOutAt, returned_at AS returnedAt
         FROM outing_requests WHERE student_id = ? ORDER BY out_at DESC, id DESC`,
      [sid],
    ),
    pool.query(
      `SELECT title, category, status, created_at AS createdAt, resolved_at AS resolvedAt
         FROM complaints WHERE student_id = ? ORDER BY created_at DESC, id DESC`,
      [sid],
    ),
  ]);
  const counts = { present: 0, absent: 0, on_leave: 0 };
  for (const a of attendance) counts[a.status] = (counts[a.status] || 0) + 1;
  const days = attendance.length;
  const pct = days ? `${Math.round((counts.present / days) * 100)}%` : '—';

  return [
    details('profile', 'Profile', [
      ['Name', p.name],
      ['Email', p.email],
      ['Phone', p.phone],
      ['Register no', p.registerNo],
      ['Department', p.department],
      ['Year', p.year],
      ['Gender', p.gender],
      ['Date of birth', fmt.date(p.dateOfBirth)],
      ['Guardian', p.guardianName],
      ['Guardian phone', p.guardianPhone],
      ['Address', p.address],
      ['Hostel', p.hostelName || 'Not allocated'],
      ['Room', p.roomNumber ? `${p.roomNumber} (floor ${p.floor})` : ''],
      ['Allocated on', fmt.date(p.allocatedOn)],
      ['Account', p.isActive ? 'Active' : 'Inactive'],
      ['Last sign-in', fmt.dateTime(p.lastLoginAt)],
    ]),
    details(
      'attendance_summary',
      'Attendance summary',
      [
        ['Days recorded', days],
        ['Present', counts.present],
        ['Absent', counts.absent],
        ['On leave', counts.on_leave],
        ['Present %', pct],
      ],
      // PDF: one strip of figures.
      { stats: true },
    ),
    section(
      'attendance',
      'Attendance',
      [col('date', 'Date', (r) => fmt.date(r.date)), col('status', 'Status'), col('hostel', 'Hostel')],
      attendance,
    ),
    section(
      'allocations',
      'Room history',
      [
        col('hostel', 'Hostel'),
        col('room', 'Room'),
        col('floor', 'Floor'),
        col('start_date', 'From', (r) => fmt.date(r.startDate)),
        col('end_date', 'To', (r) => fmt.date(r.endDate)),
        col('status', 'Status'),
      ],
      allocations,
    ),
    section(
      'leaves',
      'Leaves',
      [
        col('from_date', 'From', (r) => fmt.date(r.fromDate)),
        col('to_date', 'To', (r) => fmt.date(r.toDate)),
        col('reason', 'Reason'),
        col('status', 'Status'),
        col('review_note', 'Review note', (r) => r.reviewNote),
      ],
      leaves,
    ),
    section(
      'outings',
      'Outings',
      [
        col('destination', 'Destination'),
        col('out_at', 'Out', (r) => fmt.dateTime(r.outAt)),
        col('expected_return_at', 'Expected back', (r) => fmt.dateTime(r.expectedReturnAt)),
        col('returned_at', 'Returned', (r) => fmt.dateTime(r.returnedAt)),
        col('status', 'Status'),
      ],
      outings,
    ),
    section(
      'complaints',
      'Complaints',
      [
        col('title', 'Title'),
        col('category', 'Category'),
        col('status', 'Status'),
        col('created_at', 'Raised', (r) => fmt.dateTime(r.createdAt)),
        col('resolved_at', 'Resolved', (r) => fmt.dateTime(r.resolvedAt)),
      ],
      complaints,
    ),
    ...(await meetingSections(p)),
  ];
}

async function staffSections(p) {
  let assignment = '';
  if (p.role === 'warden') assignment = formatAssignmentSummary((await fetchAssignmentsMap([p.id])).get(p.id) || []);
  else if (p.role === CARETAKER) {
    assignment = formatCaretakerSummary((await fetchCaretakerAssignments([p.id])).get(p.id) || []);
  }
  const side = MANAGER_GENDER[p.role] || (p.role === 'warden' ? p.gender : p.hostelGender);
  return [
    details('profile', 'Profile', [
      ['Name', p.name],
      ['Email', p.email],
      ['Phone', p.phone],
      ['Role', ROLE_LABELS[p.role] || p.role],
      ['Hostel side', side ? `${SIDE_LABELS[side]} hostels` : ''],
      ['Assigned to', p.role === 'warden' || p.role === CARETAKER ? assignment || 'Nothing assigned' : undefined],
      ['Account', p.isActive ? 'Active' : 'Inactive'],
      ['Last sign-in', fmt.dateTime(p.lastLoginAt)],
      ['Added on', fmt.date(p.createdAt)],
    ]),
    ...(await meetingSections(p)),
  ];
}

/** One person's full report. */
async function report(user, id) {
  const person = await loadPerson(user, id);
  const sections = person.role === 'student' ? await studentSections(person) : await staffSections(person);
  return {
    person: {
      id: person.id,
      name: person.name,
      email: person.email,
      role: person.role,
      roleLabel: ROLE_LABELS[person.role] || person.role,
      registerNo: person.registerNo || null,
    },
    sections,
  };
}

/** The JSON the page shows: columns as `{ key, label }` and rows as display text. */
function toJson({ person, sections }) {
  return {
    person,
    sections: sections.map((s) => ({
      key: s.key,
      title: s.title,
      summary: Boolean(s.summary),
      columns: s.columns.map((c) => ({ key: c.header, label: c.label })),
      rows: s.rows.map((row) => Object.fromEntries(s.columns.map((c) => [c.header, c.value(row) ?? '']))),
    })),
  };
}

module.exports = { listPeople, report, toJson, reportableRoles, ROLE_LABELS };
