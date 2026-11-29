const service = require('./service');
const { sendList } = require('../../utils/pagination');

async function list(req, res) {
  const { rows, total, pagination } = await service.list(req.query);
  sendList(res, rows, pagination, total);
}

module.exports = { list };
