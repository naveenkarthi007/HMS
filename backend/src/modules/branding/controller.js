const logo = require('../organisations/logo');

/** Sends an organisation's logo image (members of that organisation and super admins only). */
async function organisationLogo(req, res) {
  const { data, mime } = await logo.getLogo(req.user, req.params.id);
  res.setHeader('Content-Type', mime);
  res.setHeader('Content-Length', String(data.length));
  res.setHeader('Content-Disposition', 'inline; filename="logo"');
  res.end(data);
}

module.exports = { organisationLogo };
