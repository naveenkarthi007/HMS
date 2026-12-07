const logo = require('../organisations/logo');

/** Sends an organisation's logo image (members of that organisation and super admins only). */
async function organisationLogo(req, res) {
  const { data, mime, version } = await logo.getLogo(req.user, req.params.id);
  res.setHeader('Content-Type', mime);
  res.setHeader('Content-Length', String(data.length));
  res.setHeader('Content-Disposition', 'inline; filename="logo"');
  // The logo is branding, not personal data, and its URL carries ?v=<upload time>. Only when that
  // version matches may this browser keep it, so a 10 MB logo is not downloaded on every page load.
  // Any other request (no or old version) stays uncached like the rest of the API.
  if (req.query.v && String(req.query.v) === String(version)) {
    res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
  }
  res.end(data);
}

module.exports = { organisationLogo };
