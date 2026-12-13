/**
 * Export helpers shared by every module's `GET /<resource>/export` route.
 *
 * The file type comes from `?format=` on the request URL:
 *   - `xlsx`: an Excel workbook (exceljs), one sheet with a bold, frozen header row;
 *   - `pdf`:  the branded table layout in ./pdf.js (organisation header and footer on every page);
 *   - `csv` (or no format): the original CSV, kept for scripts and the import round trip.
 * `format` is read from the raw URL because `validate()` replaces req.query with the parsed schema,
 * which drops keys the list schemas don't know.
 */
const { localDateTime } = require('./dates');
const ExcelJS = require('exceljs');
const { buildPdf } = require('./pdf');
const AppError = require('./AppError');

const FORMATS = ['csv', 'xlsx', 'pdf'];

/**
 * Escapes one cell. Values that a spreadsheet would run as a formula (=, +, -, @, tab, CR)
 * are prefixed with an apostrophe to prevent CSV/formula injection.
 */
function csvCell(value) {
  if (value === null || value === undefined) return '';
  let text = value instanceof Date ? value.toISOString() : String(value);
  if (/^[=+\-@\t\r]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * @param {Array<{ header: string, value: (row: any) => unknown }>} columns
 * @param {Array<any>} rows
 */
function toCsv(columns, rows) {
  const lines = [columns.map((c) => csvCell(c.header)).join(',')];
  for (const row of rows) lines.push(columns.map((c) => csvCell(c.value(row))).join(','));
  return `${lines.join('\r\n')}\r\n`;
}

const BOM = String.fromCharCode(0xfeff);

/** `register_no` → `Register no`; CSV keeps the raw headers because imports read them back. */
const prettyHeader = (h) => {
  const text = String(h).replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** `hostel-applications` → `Hostel applications`. */
const prettyTitle = (name) => prettyHeader(String(name).replace(/-/g, ' '));

/** A cell as plain text (Excel and PDF never evaluate it, so no formula escaping is needed). */
function cellText(value) {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 16).replace('T', ' ');
  return String(value);
}

/** Keeps numbers as numbers in Excel so they sum and sort; everything else is text. */
function excelValue(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return cellText(value);
}

/** Excel sheet names: ≤ 31 chars, none of : \ / ? * [ ], unique in the workbook. */
function sheetName(title, used) {
  const base =
    title
      .replace(/[:\\/?*[\]]/g, ' ')
      .slice(0, 31)
      .trim() || 'Sheet';
  let name = base;
  for (let i = 2; used.has(name.toLowerCase()); i += 1) name = `${base.slice(0, 31 - String(i).length - 1)} ${i}`;
  used.add(name.toLowerCase());
  return name;
}

/** Adds one sheet: bold shaded header, frozen top row, filter, widths fitted to the content (capped). */
function addSheet(workbook, used, { title, columns, rows }) {
  const sheet = workbook.addWorksheet(sheetName(title, used), { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.addRow(columns.map((c) => prettyHeader(c.header)));
  for (const row of rows) sheet.addRow(columns.map((c) => excelValue(c.value(row))));
  const header = sheet.getRow(1);
  header.font = { bold: true };
  header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE5E7EB' } };
  columns.forEach((c, i) => {
    let width = prettyHeader(c.header).length;
    for (const row of rows) width = Math.max(width, cellText(c.value(row)).length);
    sheet.getColumn(i + 1).width = Math.min(Math.max(width + 2, 8), 50);
  });
  if (columns.length) sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
  return sheet;
}

/**
 * @param {Array<{ title: string, columns: Array<{header: string, value: Function}>, rows: Array<any> }>} sections
 * @returns {Promise<Buffer>}
 */
async function buildWorkbook(sections) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Hostel Management';
  workbook.created = new Date();
  const used = new Set();
  for (const section of sections) addSheet(workbook, used, section);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

/** The requested export format; 400 for anything unknown. */
function requestedFormat(req) {
  const raw = rawParam(req, 'format');
  const format = (raw || 'csv').toLowerCase();
  if (!FORMATS.includes(format)) {
    throw new AppError(400, 'INVALID_FORMAT', 'Export format must be xlsx or pdf', { format: 'Choose Excel or PDF' });
  }
  return format;
}

const CONTENT_TYPES = {
  csv: 'text/csv; charset=utf-8',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pdf: 'application/pdf',
};

/** Writes a file download with its row count (the page shows "Exported N rows"). */
function sendFile(res, { name, format, body, rowCount }) {
  const stamp = new Date().toISOString().slice(0, 10);
  const safeName = String(name).replace(/[^\w.-]+/g, '-');
  res.setHeader('Content-Type', CONTENT_TYPES[format]);
  res.setHeader('Content-Disposition', `attachment; filename="${safeName}-${stamp}.${format}"`);
  res.setHeader('X-Row-Count', String(rowCount));
  res.send(body);
}

/** Raw query-string value (validate() replaces req.query with the parsed schema, dropping unknown keys). */
function rawParam(req, key) {
  return req?.originalUrl ? new URL(req.originalUrl, 'http://local').searchParams.get(key) : null;
}

/**
 * What the export picker asked for:
 *   - `?columns=register_no,name`: only these columns (by CSV header), in the export's own order;
 *   - `?ids=4,9`: only these rows (by `id`), still limited to what the filters and the user's scope return;
 *   - `?describe=1`: no file, just the column list and the matching row count.
 */
function pickExport(req, allColumns, allRows) {
  let columns = allColumns;
  const wanted = rawParam(req, 'columns');
  if (wanted !== null) {
    const keys = new Set(
      wanted
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean),
    );
    columns = allColumns.filter((c) => keys.has(c.header));
    if (!columns.length) {
      throw new AppError(400, 'NO_COLUMNS', 'Choose at least one column to export', {
        columns: 'Choose at least one column',
      });
    }
  }
  let rows = allRows;
  const ids = rawParam(req, 'ids');
  if (ids !== null) {
    const keep = new Set(
      ids
        .split(',')
        .map((v) => Number(v))
        .filter((n) => Number.isInteger(n) && n > 0),
    );
    if (!keep.size)
      throw new AppError(400, 'NO_ROWS', 'Choose at least one row to export', { ids: 'Choose at least one row' });
    rows = allRows.filter((r) => keep.has(Number(r.id)));
  }
  return { columns, rows, describe: rawParam(req, 'describe') === '1' };
}

/**
 * Sends one table as CSV, Excel or PDF, following `?format=` (see top of file).
 * @param {import('express').Response} res
 * @param {string} name  file name stem, e.g. `students`
 * @param {Array<{ header: string, value: (row: any) => unknown }>} columns
 * @param {Array<any>} rows
 * @param {{ title?: string, subtitle?: string, lines?: string[] }} [pdf]  PDF heading; defaults to the name made readable
 */
async function sendExport(res, name, allColumns, allRows, pdf = {}) {
  const req = res.req;
  const { columns, rows, describe } = pickExport(req, allColumns, allRows);
  if (describe) {
    res.json({
      success: true,
      data: {
        columns: allColumns.map((c) => ({ key: c.header, label: prettyHeader(c.header) })),
        rowCount: rows.length,
      },
    });
    return;
  }
  const format = requestedFormat(req);
  const title = pdf.title || prettyTitle(name);
  let body;
  if (format === 'csv') body = BOM + toCsv(columns, rows);
  else if (format === 'xlsx') body = await buildWorkbook([{ title, columns, rows }]);
  else {
    body = await buildPdf({
      // Header: "COMPLAINTS REPORT", or the caller's own title (e.g. "Mess menu") and lines.
      title: pdf.title || `${title} report`,
      lines: pdf.lines,
      subtitle: pdf.subtitle,
      hideClosingNote: pdf.hideClosingNote,
      organisationId: req.user?.organisationId,
      sections: [{ title, columns, rows, hideCount: pdf.hideCount }],
    });
  }
  sendFile(res, { name, format, body, rowCount: rows.length });
}

// Small formatting helpers for export columns.
const fmt = {
  // DATE columns arrive as 'YYYY-MM-DD' strings; DATETIME columns as Date objects (stored in UTC).
  date: (v) => (v ? (v instanceof Date ? localDateTime(v).slice(0, 10) : String(v).slice(0, 10)) : ''),
  // Shown in the institutes' time zone (APP_TIMEZONE, e.g. IST), not UTC.
  dateTime: (v) => localDateTime(v),
  yesNo: (v) => (v ? 'yes' : 'no'),
};

module.exports = {
  csvCell,
  toCsv,
  sendExport,
  pickExport,
  buildWorkbook,
  buildPdf,
  requestedFormat,
  sendFile,
  prettyTitle,
  fmt,
};
