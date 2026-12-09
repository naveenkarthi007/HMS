const service = require('./service');
const attendance = require('./attendance');
const { sendList, sendData } = require('../../utils/pagination');
const { sendExport, fmt } = require('../../utils/exporter');

async function list(req, res) {
  const { rows, total, pagination } = await service.list(req.user, req.query);
  sendList(res, rows, pagination, total);
}

async function getById(req, res) {
  sendData(res, await service.getById(req.user, req.params.id));
}

async function create(req, res) {
  sendData(res, await service.create(req.user, req.body), 201);
}

async function update(req, res) {
  sendData(res, await service.update(req.user, req.params.id, req.body));
}

async function cancel(req, res) {
  sendData(res, await service.cancel(req.user, req.params.id));
}

async function options(req, res) {
  sendData(res, await service.options(req.user));
}

async function invitees(req, res) {
  sendData(res, await service.invitees(req.user, req.query));
}

async function getSettings(req, res) {
  sendData(res, await attendance.getSettings(req.user));
}

async function updateSettings(req, res) {
  sendData(res, await attendance.updateSettings(req.user, req.body));
}

async function codes(req, res) {
  sendData(res, await attendance.getCodes(req.user, req.params.id));
}

async function attend(req, res) {
  sendData(res, await attendance.attend(req.user, req.params.id, req.body));
}

async function attendanceList(req, res) {
  sendData(res, await attendance.attendance(req.user, req.params.id));
}

async function endMeeting(req, res) {
  sendData(res, await attendance.endMeeting(req.user, req.params.id));
}

async function extend(req, res) {
  sendData(res, await attendance.extend(req.user, req.params.id, req.body));
}

async function uploadPhotos(req, res) {
  sendData(res, await attendance.uploadPhotos(req.user, req.params.id, req.photos));
}

async function review(req, res) {
  sendData(res, await attendance.review(req.user, req.params.id, req.body));
}

async function listPhotos(req, res) {
  sendData(res, await attendance.listPhotos(req.user, req.params.id));
}

async function getPhoto(req, res) {
  const photo = await attendance.getPhoto(req.user, req.params.id, req.params.photoId);
  res.set({
    'Content-Type': photo.mimeType,
    'Content-Disposition': `inline; filename="${photo.fileName.replace(/"/g, '')}"`,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.send(photo.data);
}

const REVIEW_LABELS = { not_submitted: '', pending: 'pending', approved: 'approved', rejected: 'rejected' };

const STAFF_ONLY_COLUMNS = new Set([
  'started',
  'attended',
  'photos',
  'photo_review',
  'reviewed_by',
  'rejection_reason',
]);

const MEETING_COLUMNS = [
  { header: 'id', value: (m) => m.id },
  { header: 'title', value: (m) => m.title },
  { header: 'starts_at', value: (m) => fmt.dateTime(m.startsAt) },
  { header: 'ends_at', value: (m) => fmt.dateTime(m.endsAt) },
  { header: 'location', value: (m) => m.location },
  { header: 'status', value: (m) => m.stage.replace(/_/g, ' ') },
  { header: 'started', value: (m) => (m.canSeeAttendance ? m.startedCount : '') },
  { header: 'attended', value: (m) => (m.canSeeAttendance ? m.attendedCount : '') },
  {
    header: 'my_attendance',
    value: (m) =>
      m.myAttendance ? (m.myAttendance.endedAt ? 'attended' : m.myAttendance.startedAt ? 'started' : 'not yet') : '',
  },
  { header: 'photos', value: (m) => m.photoCount },
  { header: 'photo_review', value: (m) => (m.requiresProof ? REVIEW_LABELS[m.reviewStatus] : 'not required') },
  { header: 'reviewed_by', value: (m) => m.reviewedByName },
  { header: 'rejection_reason', value: (m) => m.rejectionReason },
  { header: 'organiser', value: (m) => m.organiserName },
  { header: 'organiser_role', value: (m) => m.organiserRoleLabel },
  { header: 'invited', value: (m) => m.audienceSummary },
  { header: 'agenda', value: (m) => m.agenda },
];

async function exportCsv(req, res) {
  const { rows } = await service.list(req.user, { ...req.query, exportAll: true });
  // Students see no review / attendance-count columns.
  const columns =
    req.user.role === 'student' ? MEETING_COLUMNS.filter((c) => !STAFF_ONLY_COLUMNS.has(c.header)) : MEETING_COLUMNS;
  await sendExport(res, 'meetings', columns, rows);
}

module.exports = {
  exportColumns: MEETING_COLUMNS,
  list,
  getById,
  create,
  update,
  cancel,
  options,
  invitees,
  exportCsv,
  getSettings,
  updateSettings,
  codes,
  attend,
  attendanceList,
  endMeeting,
  extend,
  uploadPhotos,
  review,
  listPhotos,
  getPhoto,
};
