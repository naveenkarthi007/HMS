/**
 * Live updates, part 1: "this changed" signals.
 *
 * Every change is already written to the audit log, so `logAudit` (modules/audit/service.js) calls `publishAudit`.
 * Only the entities listed here become live events, and only after the database transaction has committed.
 * Signals are collected for a moment per organisation and type, then handed to the live server (live/server.js).
 * Without a live server (scripts, migrations) everything here does nothing.
 *
 * This file must not import any module service: the services import it through the audit log.
 */
const { afterCommit } = require('../config/db');

const BATCH_MS = 50;

const TYPE_OF_ENTITY = {
  leave_requests: 'leave',
  outing_requests: 'outing',
  visitor_requests: 'visitor',
  complaints: 'complaint',
  disciplinary_issues: 'discipline',
  hostel_applications: 'application',
  allocations: 'allocation',
  rooms: 'room',
  smart_card_requests: 'smart-card',
  notices: 'notice',
  meetings: 'meeting',
  attendance: 'attendance',
  mess_menus: 'mess',
};

const BOOKING_ACTION = /^(?:open|close)_booking_(male|female)$/;
/** Failed codes change nothing anybody can see. */
const IGNORED_ACTIONS = new Set(['otp_failed']);
/** A check-in matters to that person and the staff, not to everyone invited. */
const CHECK_IN_ACTIONS = new Set(['attend_start', 'attend_end']);

let handler = null;
let pending = new Map();
let timer = null;

/** The live server registers `{ deliver(batch), recheck(filter), recipients(organisationId, type, ids) }`. */
function setHandler(next) {
  handler = next;
  if (next) return;
  clearTimeout(timer);
  timer = null;
  pending = new Map();
}

function flush() {
  timer = null;
  const batches = [...pending.values()];
  pending = new Map();
  if (handler) for (const batch of batches) handler.deliver(batch);
}

/**
 * Queues one signal. `ids` are record ids; `previous` is a Map(userId → Set(ids)) of people who could see the
 * record before the change (it may be deleted or retargeted since).
 */
function publish({ organisationId, type, ids = [], onlyStudent = null, studentIds = [], genders = [], previous }) {
  if (!handler || !organisationId) return;
  const key = `${organisationId}|${type}|${onlyStudent ?? ''}`;
  let batch = pending.get(key);
  if (!batch) {
    batch = {
      organisationId: Number(organisationId),
      type,
      onlyStudent,
      ids: new Set(),
      studentIds: new Set(),
      genders: new Set(),
      previous: new Map(),
    };
    pending.set(key, batch);
  }
  for (const id of ids) batch.ids.add(Number(id));
  for (const id of studentIds) batch.studentIds.add(Number(id));
  for (const gender of genders) batch.genders.add(gender);
  for (const [userId, seen] of previous || []) {
    batch.previous.set(userId, new Set([...(batch.previous.get(userId) || []), ...seen]));
  }
  if (!timer) timer = setTimeout(flush, BATCH_MS);
}

/** Turns an audit entry into live signals. `live` carries what the audit row does not hold. */
function publishAudit({ organisationId, userId, action, entity, entityId, meta, live = {} }, conn) {
  if (!handler || !organisationId || IGNORED_ACTIONS.has(action)) return;
  const signals = [];
  const booking = entity === 'organisations' && BOOKING_ACTION.exec(action);
  const type = TYPE_OF_ENTITY[entity];
  if (booking) {
    signals.push({ type: 'booking', genders: [booking[1]] });
  } else if (type === 'attendance') {
    signals.push({ type, studentIds: live.studentIds });
  } else if (type === 'mess') {
    signals.push({ type, genders: live.genders || [meta?.gender].filter(Boolean) });
  } else if (type && entityId) {
    signals.push({
      type,
      ids: [entityId],
      previous: live.previous,
      onlyStudent: CHECK_IN_ACTIONS.has(action) ? userId : null,
    });
    // A bed taken or freed also changes the room (its residents see each other as roommates).
    if (type === 'allocation' && meta?.roomId) signals.push({ type: 'room', ids: [meta.roomId] });
  }
  if (signals.length) {
    afterCommit(conn, () => signals.forEach((signal) => publish({ organisationId, ...signal })));
  }
}

/**
 * Who can see a record right now. Call it before deleting or retargeting a record and pass the result to
 * `logAudit({ …, live: { previous } })`. Never fails: live updates must not block the change itself.
 */
async function recipientsBefore(organisationId, type, id) {
  if (!handler || !organisationId) return undefined;
  try {
    return await handler.recipients(Number(organisationId), type, [Number(id)]);
  } catch (err) {
    console.error('[live] could not load recipients:', err.code || err.message);
    return undefined;
  }
}

/**
 * Sign-ins may have ended: look again at the sockets of a session, a user or an organisation and close those
 * that are no longer allowed. `filter`: { sessionId } | { userId } | { organisationId }.
 */
function recheckSessions(filter, conn) {
  if (handler) afterCommit(conn, () => handler?.recheck(filter));
}

module.exports = { setHandler, publishAudit, recipientsBefore, recheckSessions };
