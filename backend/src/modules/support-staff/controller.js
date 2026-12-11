const { buildMeta, sendData } = require('../../utils/pagination');
const { sendExport, fmt } = require('../../utils/exporter');

const STAFF_COLUMNS = [
  { header: 'name', value: (m) => m.name },
  { header: 'email', value: (m) => m.email },
  { header: 'hostel_side', value: (m) => (m.hostelGender === 'female' ? 'Girls' : 'Boys') },
  { header: 'gender', value: (m) => m.gender },
  { header: 'phone', value: (m) => m.phone },
  { header: 'is_active', value: (m) => fmt.yesNo(m.isActive) },
  { header: 'last_login', value: (m) => fmt.dateTime(m.lastLoginAt) },
];

/** Caretakers also export what they look after. */
const CARETAKER_COLUMNS = [...STAFF_COLUMNS, { header: 'assignments', value: (m) => m.assignmentSummary }];

function createController(service, exportName) {
  return {
    async list(req, res) {
      const { rows, total, pagination, roleEnabled, enabledSides } = await service.list(req.user, req.query);
      // meta.roleEnabled / enabledSides tell the page whether, and for which hostel sides, users may be created.
      res.status(200).json({
        success: true,
        data: rows,
        meta: { ...buildMeta(pagination, total), roleEnabled, enabledSides },
      });
    },
    async getById(req, res) {
      sendData(res, await service.getById(req.user, req.params.id));
    },
    async create(req, res) {
      sendData(res, await service.create(req.user, req.body), 201);
    },
    async update(req, res) {
      sendData(res, await service.update(req.user, req.params.id, req.body));
    },
    async remove(req, res) {
      await service.remove(req.user, req.params.id);
      sendData(res, { deleted: true });
    },
    async exportCsv(req, res) {
      const { rows } = await service.list(req.user, { ...req.query, exportAll: true });
      const columns =
        exportName === 'caretakers'
          ? CARETAKER_COLUMNS
          : STAFF_COLUMNS.filter((c) => exportName !== 'security-staff' || c.header !== 'hostel_side');
      await sendExport(res, exportName, columns, rows);
    },
  };
}

module.exports = { createController, STAFF_COLUMNS, CARETAKER_COLUMNS };
