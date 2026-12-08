const service = require('./service');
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
  sendData(res, await service.create(req.user, req.body, req.files), 201);
}

async function getAttachment(req, res) {
  const { fileName, mimeType, data } = await service.getAttachment(req.user, req.params.id, req.params.attachmentId);
  res.setHeader('Content-Type', mimeType);
  res.setHeader('Content-Length', String(data.length));
  res.setHeader('Content-Disposition', `inline; filename="${fileName.replace(/"/g, '')}"`);
  res.end(data);
}

async function update(req, res) {
  sendData(res, await service.update(req.user, req.params.id, req.body));
}

const COMPLAINT_COLUMNS = [
  { header: 'id', value: (c) => c.id },
  { header: 'raised_at', value: (c) => fmt.dateTime(c.createdAt) },
  { header: 'title', value: (c) => c.title },
  { header: 'category', value: (c) => c.category },
  { header: 'priority', value: (c) => c.priority },
  { header: 'status', value: (c) => c.status },
  { header: 'description', value: (c) => c.description },
  { header: 'student', value: (c) => c.studentName },
  { header: 'register_no', value: (c) => c.registerNo },
  { header: 'gender', value: (c) => c.gender },
  { header: 'hostel', value: (c) => c.hostelName },
  { header: 'floor', value: (c) => (c.floor !== null && c.floor !== undefined ? c.floor : '') },
  { header: 'room_number', value: (c) => c.roomNumber },
  { header: 'assigned_to', value: (c) => c.assignedToName },
  { header: 'resolved_at', value: (c) => fmt.dateTime(c.resolvedAt) },
];

async function exportCsv(req, res) {
  const { rows } = await service.list(req.user, { ...req.query, exportAll: true });
  await sendExport(res, 'complaints', COMPLAINT_COLUMNS, rows);
}

module.exports = { exportColumns: COMPLAINT_COLUMNS, list, getById, create, getAttachment, update, exportCsv };
