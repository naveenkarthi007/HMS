/**
 * Live updates, part 2: who may hear about a change.
 *
 * The rule is "whoever could read the record through the REST API". Staff are checked with the same scope
 * functions the REST lists use (each service's `visibleIds`), read fresh from the database for every batch.
 * Students hear about their own records; notices, meetings, menus and booking reach the students they are for.
 */
const { pool } = require('../config/db');
const { ADMIN_ROLES, STAFF_ROLES, SUPPORT_ROLES, MESS_MANAGER, CARETAKER, SECURITY } = require('../utils/roles');
const { getManagedGender } = require('../utils/roles');

const leaves = require('../modules/leaves/service');
const outings = require('../modules/outings/service');
const visitors = require('../modules/visitors/service');
const complaints = require('../modules/complaints/service');
const discipline = require('../modules/discipline/service');
const applications = require('../modules/applications/service');
const allocations = require('../modules/allocations/service');
const rooms = require('../modules/rooms/service');
const smartCards = require('../modules/smart-cards/service');
const notices = require('../modules/notices/service');
const meetings = require('../modules/meetings/service');
const attendance = require('../modules/attendance/service');
const mess = require('../modules/mess/service');

/** Checks running at the same time, so a large batch never takes every database connection. */
const CONCURRENCY = 3;

/** `staff`: the non-student roles of the matching REST routes. `owners`: whose record it is. */
const ownedBy = (table) => `SELECT x.id, s.user_id AS userId FROM ${table} x
  JOIN students s ON s.id = x.student_id WHERE x.id IN (?)`;

const TYPES = {
  leave: { staff: STAFF_ROLES, visible: leaves.visibleIds, owners: ownedBy('leave_requests') },
  outing: { staff: STAFF_ROLES, visible: outings.visibleIds, owners: ownedBy('outing_requests') },
  visitor: { staff: [...STAFF_ROLES, SECURITY], visible: visitors.visibleIds, owners: ownedBy('visitor_requests') },
  complaint: { staff: [...STAFF_ROLES, CARETAKER], visible: complaints.visibleIds, owners: ownedBy('complaints') },
  // Staff only: students are never told about an issue.
  discipline: { staff: [...STAFF_ROLES, CARETAKER], visible: discipline.visibleIds },
  application: { staff: ADMIN_ROLES, visible: applications.visibleIds, owners: ownedBy('hostel_applications') },
  allocation: { staff: STAFF_ROLES, visible: allocations.visibleIds, owners: ownedBy('allocations') },
  'smart-card': { staff: STAFF_ROLES, visible: smartCards.visibleIds, owners: ownedBy('smart_card_requests') },
  room: {
    staff: [...STAFF_ROLES, CARETAKER],
    visible: rooms.visibleIds,
    owners: `SELECT a.room_id AS id, s.user_id AS userId FROM allocations a
               JOIN students s ON s.id = a.student_id WHERE a.room_id IN (?) AND a.status = 'active'`,
  },
  notice: { staff: STAFF_ROLES, visible: notices.visibleIds, studentKey: noticeKey },
  meeting: { staff: [...STAFF_ROLES, ...SUPPORT_ROLES], visible: meetings.visibleIds, studentKey: meetingKey },
};

async function eachLimited(items, fn) {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
      while (queue.length) await fn(queue.shift());
    }),
  );
}

/** Where the given students live and their year: all that notice and meeting targeting looks at. */
async function studentContexts(userIds) {
  const [rows] = await pool.query(
    `SELECT s.user_id AS userId, u.gender, s.year, r.id AS roomId, r.hostel_id AS hostelId, r.floor,
            h.gender AS hostelGender
       FROM students s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN allocations a ON a.student_id = s.id AND a.status = 'active'
       LEFT JOIN rooms r ON r.id = a.room_id
       LEFT JOIN hostels h ON h.id = r.hostel_id
      WHERE s.user_id IN (?)`,
    [userIds],
  );
  return rows;
}

async function noticeKey() {
  return (c) => [c.gender, c.hostelId, c.floor, c.year].join('|');
}

/** Students invited by name are checked one by one; a warden's groups also depend on the room. */
async function meetingKey(ids) {
  const [named] = await pool.query(
    "SELECT DISTINCT user_id AS userId FROM meeting_audience WHERE meeting_id IN (?) AND audience_type = 'user'",
    [ids],
  );
  const [byWarden] = await pool.query(
    "SELECT id FROM meetings WHERE id IN (?) AND organiser_role = 'warden' LIMIT 1",
    [ids],
  );
  const names = new Set(named.map((n) => n.userId));
  return (c) =>
    names.has(c.userId) ? `user ${c.userId}` : [c.hostelId, c.floor, c.year, byWarden[0] ? c.roomId : ''].join('|');
}

/**
 * Which students a notice or meeting reaches. Students in the same place and year always get the same answer, so
 * the service's own rule runs once per group instead of once per student.
 */
async function targetedStudents(config, students, ids, add) {
  if (!students.length) return;
  const keyOf = await config.studentKey(ids);
  const userById = new Map(students.map((u) => [u.id, u]));
  const groups = new Map();
  for (const context of await studentContexts([...userById.keys()])) {
    const key = keyOf(context);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(context.userId);
  }
  await eachLimited(groups.values(), async (userIds) => {
    const seen = await config.visible(userById.get(userIds[0]), ids);
    if (seen.length) for (const userId of userIds) add(userId, seen);
  });
}

async function ownersOfStudents(studentIds) {
  if (!studentIds.length) return new Set();
  const [rows] = await pool.query('SELECT user_id AS userId FROM students WHERE id IN (?)', [studentIds]);
  return new Set(rows.map((r) => r.userId));
}

/**
 * `users`: the connected users of the organisation, freshly loaded.
 * Returns Map(userId → Set(record ids)); the set is empty for types without a record id.
 */
async function findRecipients(users, { type, ids = [], studentIds = [], genders = [], onlyStudent = null }) {
  const result = new Map();
  const add = (userId, seen = []) =>
    result.set(userId, new Set([...(result.get(userId) || []), ...seen.map(Number)]));
  const students = users.filter((u) => u.role === 'student');
  const staffOf = (roles) => users.filter((u) => roles.includes(u.role));

  if (type === 'booking') {
    for (const user of staffOf(ADMIN_ROLES)) {
      const managed = getManagedGender(user);
      if (!managed || genders.includes(managed)) add(user.id);
    }
    for (const user of students) if (genders.includes(user.gender)) add(user.id);
    return result;
  }
  if (type === 'mess') {
    for (const user of staffOf([...STAFF_ROLES, MESS_MANAGER])) {
      if (mess.accessibleSides(user).some((side) => genders.includes(side))) add(user.id);
    }
    if (students.length) {
      const contexts = await studentContexts(students.map((u) => u.id));
      for (const c of contexts) if (genders.includes(c.hostelGender)) add(c.userId);
    }
    return result;
  }
  if (type === 'attendance') {
    if (!studentIds.length) return result;
    const owners = await ownersOfStudents(studentIds);
    for (const user of students) if (owners.has(user.id)) add(user.id);
    await eachLimited(staffOf(STAFF_ROLES), async (user) => {
      if (await attendance.canSeeAnyOf(user, studentIds)) add(user.id);
    });
    return result;
  }

  const config = TYPES[type];
  if (!config || !ids.length) return result;
  await eachLimited(staffOf(config.staff), async (user) => {
    const seen = await config.visible(user, ids);
    if (seen.length) add(user.id, seen);
  });
  if (config.studentKey) {
    const reached = onlyStudent ? students.filter((u) => u.id === onlyStudent) : students;
    await targetedStudents(config, reached, ids, add);
  } else if (config.owners && students.length) {
    const online = new Set(students.map((u) => u.id));
    const [owners] = await pool.query(config.owners, [ids]);
    for (const { id, userId } of owners) if (online.has(userId)) add(userId, [id]);
  }
  return result;
}

module.exports = { findRecipients };
