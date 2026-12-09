const service = require('./service');
const { sendData, sendList } = require('../../utils/pagination');
const { buildPdf, buildWorkbook, requestedFormat, sendFile } = require('../../utils/exporter');
const AppError = require('../../utils/AppError');
const { logAudit } = require('../audit/service');

async function listPeople(req, res) {
  const { rows, total, pagination } = await service.listPeople(req.user, req.query);
  sendList(res, rows, pagination, total);
}

async function getReport(req, res) {
  sendData(res, service.toJson(await service.report(req.user, req.params.id)));
}

/** Fuller section names for the printed report (the page keeps its short ones). */
const PDF_TITLES = {
  profile: (p) => `${p.roleLabel} profile`,
  attendance: () => 'Attendance details',
  allocations: () => 'Room allocation history',
};

/** The chosen sections of one person's report as Excel (a sheet per section) or PDF. Audited. */
async function exportReport(req, res) {
  const format = requestedFormat(req);
  if (format === 'csv') throw new AppError(400, 'INVALID_FORMAT', 'Reports export as Excel or PDF');
  const { person, sections: all } = await service.report(req.user, req.params.id);
  const wanted = req.query.sections ? new Set(req.query.sections.split(',')) : null;
  const sections = all
    .filter((s) => !wanted || wanted.has(s.key))
    // Files show the readable labels as headers.
    .map((s) => ({ ...s, columns: s.columns.map((c) => ({ header: c.label, value: c.value })) }));
  if (!sections.length) {
    throw new AppError(400, 'NO_SECTIONS', 'Choose at least one section', { sections: 'Choose at least one section' });
  }
  const body =
    format === 'pdf'
      ? await buildPdf({
          title: 'Individual report',
          lines: [
            { text: `${person.name}  |  ${person.roleLabel}`, bold: true },
            ...(person.registerNo ? [`Register No.: ${person.registerNo}`] : []),
          ],
          organisationId: req.user.organisationId,
          sections: sections.map((s) => ({ ...s, title: PDF_TITLES[s.key]?.(person) ?? s.title })),
        })
      : await buildWorkbook(sections);
  await logAudit({
    organisationId: req.user.organisationId,
    userId: req.user.id,
    action: 'report_export',
    entity: 'user',
    entityId: person.id,
    meta: { format, sections: sections.map((s) => s.key), name: person.name },
  });
  sendFile(res, {
    name: `report-${person.name}`,
    format,
    body,
    rowCount: sections.reduce((n, s) => n + s.rows.length, 0),
  });
}

module.exports = { listPeople, getReport, exportReport };
