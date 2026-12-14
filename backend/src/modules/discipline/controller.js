const service = require('./service');
const { sendList, sendData } = require('../../utils/pagination');
const { sendExport, fmt } = require('../../utils/exporter');

async function list(req, res) {
  const { rows, total, pagination } = await service.list(req.user, req.query);
  sendList(res, rows, pagination, total);
}

async function summary(req, res) {
  sendData(res, await service.summary(req.user));
}

async function students(req, res) {
  sendData(res, await service.findStudents(req.user, req.query.search));
}

async function getById(req, res) {
  sendData(res, await service.getById(req.user, req.params.id));
}

async function create(req, res) {
  sendData(res, await service.create(req.user, req.body, req.files), 201);
}

async function getAttachment(req, res) {
  const { fileName, mimeType, data } = await service.getAttachment(req.user, req.params.id, req.params.attachmentId);
  res.setHeader('Content-Type', mimeType);
  res.setHeader('Content-Length', String(data.length));
  res.setHeader('Content-Disposition', `inline; filename="${fileName.replace(/"/g, '')}"`);
  res.end(data);
}

async function recordAction(req, res) {
  sendData(res, await service.recordAction(req.user, req.params.id, req.body));
}

async function close(req, res) {
  sendData(res, await service.close(req.user, req.params.id, req.body));
}

async function reopen(req, res) {
  sendData(res, await service.reopen(req.user, req.params.id, req.body));
}

const COLUMNS = [
  { header: 'id', value: (d) => d.id },
  { header: 'incident_date', value: (d) => fmt.date(d.incidentDate) },
  { header: 'type', value: (d) => d.category.replace(/_/g, ' ') },
  { header: 'status', value: (d) => d.status.replace(/_/g, ' ') },
  { header: 'student', value: (d) => d.studentName },
  { header: 'register_no', value: (d) => d.registerNo },
  { header: 'hostel', value: (d) => d.hostelName },
  { header: 'room_number', value: (d) => d.roomNumber },
  { header: 'description', value: (d) => d.description },
  { header: 'reported_by', value: (d) => d.reportedByName },
  { header: 'reported_at', value: (d) => fmt.dateTime(d.createdAt) },
  { header: 'closed_at', value: (d) => fmt.dateTime(d.closedAt) },
];

async function exportFile(req, res) {
  const { rows } = await service.list(req.user, { ...req.query, exportAll: true });
  await sendExport(res, 'disciplinary-issues', COLUMNS, rows);
}

module.exports = { list, summary, students, getById, create, getAttachment, recordAction, close, reopen, exportFile };
