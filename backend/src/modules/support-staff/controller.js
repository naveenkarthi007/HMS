const { buildMeta, sendData } = require('../../utils/pagination');
const { sendCsv, fmt } = require('../../utils/exporter');

const STAFF_COLUMNS = [
  { header: 'name', value: (m) => m.name },
  { header: 'email', value: (m) => m.email },
  { header: 'gender', value: (m) => m.gender },
  { header: 'phone', value: (m) => m.phone },
  { header: 'is_active', value: (m) => fmt.yesNo(m.isActive) },
  { header: 'last_login', value: (m) => fmt.dateTime(m.lastLoginAt) },
];

function createController(service, exportName) {
  return {
    async list(req, res) {
      const { rows, total, pagination, roleEnabled } = await service.list(req.user, req.query);
      // meta.roleEnabled tells the page whether new users of this role may be created.
      res.status(200).json({ success: true, data: rows, meta: { ...buildMeta(pagination, total), roleEnabled } });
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
      sendCsv(res, exportName, STAFF_COLUMNS, rows);
    },
  };
}

module.exports = { createController };
