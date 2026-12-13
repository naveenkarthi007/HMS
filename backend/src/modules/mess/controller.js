const service = require('./service');
const { sendData } = require('../../utils/pagination');
const { sendExport, fmt, requestedFormat } = require('../../utils/exporter');
const AppError = require('../../utils/AppError');

async function month(req, res) {
  const result = await service.month(req.user, req.query);
  res.json({
    success: true,
    data: result,
    meta: { page: 1, limit: result.menus.length, total: result.menus.length, totalPages: 1 },
  });
}

async function upsert(req, res) {
  sendData(res, await service.upsert(req.user, req.params, req.body));
}

async function remove(req, res) {
  await service.remove(req.user, req.params);
  sendData(res, { deleted: true });
}

const MESS_COLUMNS = [
  { header: 'gender', value: (m) => m.gender },
  { header: 'date', value: (m) => fmt.date(m.date) },
  { header: 'breakfast', value: (m) => m.breakfast },
  { header: 'lunch', value: (m) => m.lunch },
  { header: 'snacks', value: (m) => m.snacks },
  { header: 'dinner', value: (m) => m.dinner },
  { header: 'notes', value: (m) => m.notes },
];

async function exportCsv(req, res) {
  const format = requestedFormat(req);
  // Students may download only their hostel's menu, and only as a PDF.
  if (req.user.role === 'student' && format !== 'pdf') {
    throw new AppError(403, 'FORBIDDEN', 'Students can download the mess menu as a PDF only');
  }
  const result = await service.month(req.user, req.query);
  const side = result.gender || 'none';
  const rows = result.menus.map((m) => ({ ...m, gender: side }));
  const monthLabel = new Date(`${result.month}-01T00:00:00Z`).toLocaleString('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const isPdf = format === 'pdf';
  const columns = isPdf ? MESS_COLUMNS.filter((c) => c.header !== 'gender' && c.header !== 'notes') : MESS_COLUMNS;
  const sideLabel = isPdf ? null : { male: "Boys' hostels", female: "Girls' hostels" }[side];
  await sendExport(res, ['mess-menu', side, result.month].join('-'), columns, rows, {
    title: 'Mess menu',
    lines: [monthLabel, sideLabel].filter(Boolean),
    hideCount: isPdf,
    hideClosingNote: isPdf,
  });
}

async function importCsv(req, res) {
  sendData(res, await service.importCsv(req.user, req.body), 201);
}

module.exports = { exportColumns: MESS_COLUMNS, month, upsert, remove, exportCsv, importCsv };
