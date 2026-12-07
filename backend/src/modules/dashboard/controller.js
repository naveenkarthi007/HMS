const service = require('./service');
const { sendData } = require('../../utils/pagination');

async function summary(req, res) {
  sendData(res, await service.summary(req.user, req.query));
}

async function platform(req, res) {
  sendData(res, await service.platform());
}

async function support(req, res) {
  sendData(res, await service.support(req.user));
}

module.exports = { summary, platform, support };
