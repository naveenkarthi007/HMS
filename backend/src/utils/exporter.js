/**
 * Export helpers shared by every module's `GET /<resource>/export` route.
 *
 * The file type comes from `?format=` on the request URL:
 *   - `xlsx`: an Excel workbook (exceljs), one sheet with a bold, frozen header row;
 *   - `pdf`:  a landscape table (pdfmake) with the organisation, title, date and page numbers;
 *   - `csv` (or no format): the original CSV, kept for scripts and the import round trip.
 * `format` is read from the raw URL because `validate()` replaces req.query with the parsed schema,
 * which drops keys the list schemas don't know.
 */
const ExcelJS = require('exceljs');
// pdfmake 0.2.x: its pdfkit fork is CommonJS, so it loads on Node 20 (0.3.x needs fontkit 3, ESM-only).
const PdfPrinter = require('pdfmake');
const robotoVfs = require('pdfmake/build/vfs_fonts');
const { pool } = require('../config/db');
const AppError = require('./AppError');

const FORMATS = ['csv', 'xlsx', 'pdf'];
/** Roboto from pdfmake's bundled font file, as Buffers: no font files are read from disk or the network. */
const font = (file) => Buffer.from(robotoVfs[file], 'base64');
const printer = new PdfPrinter({
  Roboto: {
    normal: font('Roboto-Regular.ttf'),
    bold: font('Roboto-Medium.ttf'),
    italics: font('Roboto-Italic.ttf'),
    bolditalics: font('Roboto-MediumItalic.ttf'),
  },
});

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

/** Font size and page size that keep a table of `count` columns readable. */
function pdfSizing(count) {
  if (count <= 6) return { fontSize: 9, pageSize: 'A4' };
  if (count <= 10) return { fontSize: 8, pageSize: 'A4' };
  if (count <= 13) return { fontSize: 7, pageSize: 'A4' };
  return { fontSize: 7, pageSize: 'A3' };
}

/** Usable page width in points (landscape, 28pt side margins). */
const PAGE_WIDTH = { A4: 842 - 56, A3: 1191 - 56 };
const CELL_PADDING = 7;

/**
 * Column widths shared out by content: a column's weight is its longest value (header included),
 * clamped to 4–40 characters, so codes stay narrow and addresses get room.
 */
function columnWidths(columns, rows, pageSize) {
  const weights = columns.map((c) => {
    let longest = prettyHeader(c.header).length + 1;
    for (let i = 0; i < Math.min(rows.length, 500); i += 1)
      longest = Math.max(longest, cellText(c.value(rows[i])).length);
    return Math.min(Math.max(longest, 4), 40);
  });
  const total = weights.reduce((a, b) => a + b, 0);
  const usable = PAGE_WIDTH[pageSize] - columns.length * CELL_PADDING;
  return weights.map((w) => Math.max(24, Math.floor((usable * w) / total)));
}

/** One section as pdfmake content: heading, row count, and a table whose header repeats on each page. */
function pdfSection({ title, columns, rows, summary = false }, { pageBreak, pageSize } = {}) {
  const heading = {
    text: title,
    style: 'section',
    ...(pageBreak ? { pageBreak: 'before' } : {}),
  };
  // `summary` sections (item/value lists such as the report overview) skip the record count.
  const count = summary
    ? { text: '', margin: [0, 0, 0, 4] }
    : { text: `${rows.length} record${rows.length === 1 ? '' : 's'}`, style: 'muted', margin: [0, 0, 0, 6] };
  if (!columns.length || !rows.length) return [heading, count];
  const { fontSize } = pdfSizing(columns.length);
  return [
    heading,
    count,
    {
      fontSize,
      table: {
        headerRows: 1,
        widths: summary ? columns.map(() => 'auto') : columnWidths(columns, rows, pageSize),
        body: [
          columns.map((c) => ({ text: prettyHeader(c.header), bold: true, fillColor: '#E5E7EB' })),
          ...rows.map((row) => columns.map((c) => cellText(c.value(row)))),
        ],
      },
      layout: {
        hLineWidth: () => 0.5,
        vLineWidth: () => 0.5,
        hLineColor: () => '#D1D5DB',
        vLineColor: () => '#D1D5DB',
        paddingLeft: () => 3,
        paddingRight: () => 3,
        paddingTop: () => 2,
        paddingBottom: () => 2,
      },
    },
  ];
}

/**
 * @param {{ title: string, subtitle?: string, sections: Array<{ title, columns, rows }>, intro?: Array<any> }} doc
 *   `intro`: extra pdfmake content placed under the title (used by the organisation report).
 * @returns {Promise<Buffer>}
 */
async function buildPdf({ title, subtitle, sections, intro = [] }) {
  const widest = Math.max(0, ...sections.map((s) => s.columns.length));
  const { pageSize } = pdfSizing(widest);
  const generated = `Generated ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`;
  const single = sections.length === 1;
  const content = [
    { text: title, style: 'title' },
    { text: [subtitle, generated].filter(Boolean).join(' · '), style: 'muted', margin: [0, 0, 0, 10] },
    ...intro,
    ...sections.flatMap((s, i) =>
      pdfSection(single ? { ...s, title: '' } : s, { pageBreak: !single && (i > 0 || intro.length > 0), pageSize }),
    ),
  ];
  const doc = {
    pageSize,
    pageOrientation: 'landscape',
    pageMargins: [28, 28, 28, 32],
    info: { title, creator: 'Hostel Management' },
    defaultStyle: { font: 'Roboto', fontSize: 9 },
    styles: {
      title: { fontSize: 16, bold: true },
      section: { fontSize: 12, bold: true, margin: [0, 4, 0, 2] },
      muted: { fontSize: 8, color: '#6B7280' },
    },
    footer: (page, pages) => ({
      text: `${title} · page ${page} of ${pages}`,
      alignment: 'center',
      fontSize: 7,
      color: '#6B7280',
      margin: [0, 10, 0, 0],
    }),
    content,
  };
  return new Promise((resolve, reject) => {
    const pdf = printer.createPdfKitDocument(doc);
    const chunks = [];
    pdf.on('data', (chunk) => chunks.push(chunk));
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    pdf.on('error', reject);
    pdf.end();
  });
}

/** The requested export format; 400 for anything unknown. */
function requestedFormat(req) {
  const raw = req?.originalUrl ? new URL(req.originalUrl, 'http://local').searchParams.get('format') : null;
  const format = (raw || 'csv').toLowerCase();
  if (!FORMATS.includes(format)) {
    throw new AppError(400, 'INVALID_FORMAT', 'Export format must be xlsx or pdf', { format: 'Choose Excel or PDF' });
  }
  return format;
}

/** Name of the organisation the request works in (shown on PDFs). */
async function organisationName(user) {
  if (!user?.organisationId) return null;
  const [rows] = await pool.query('SELECT name FROM organisations WHERE id = ?', [user.organisationId]);
  return rows[0]?.name ?? null;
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

/**
 * Sends one table as CSV, Excel or PDF, following `?format=` (see top of file).
 * @param {import('express').Response} res
 * @param {string} name  file name stem, e.g. `students`
 * @param {Array<{ header: string, value: (row: any) => unknown }>} columns
 * @param {Array<any>} rows
 */
async function sendExport(res, name, columns, rows) {
  const req = res.req;
  const format = requestedFormat(req);
  const title = prettyTitle(name);
  let body;
  if (format === 'csv') body = BOM + toCsv(columns, rows);
  else if (format === 'xlsx') body = await buildWorkbook([{ title, columns, rows }]);
  else {
    const org = await organisationName(req.user);
    body = await buildPdf({ title, subtitle: org, sections: [{ title, columns, rows }] });
  }
  sendFile(res, { name, format, body, rowCount: rows.length });
}

// Small formatting helpers for export columns.
const fmt = {
  // DATE columns arrive as 'YYYY-MM-DD' strings; DATETIME columns as Date objects (UTC, like dateTime).
  date: (v) => (v ? (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10) : ''),
  dateTime: (v) => {
    if (!v) return '';
    const d = v instanceof Date ? v : new Date(v);
    return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 16).replace('T', ' ');
  },
  yesNo: (v) => (v ? 'yes' : 'no'),
};

module.exports = {
  csvCell,
  toCsv,
  sendExport,
  buildWorkbook,
  buildPdf,
  requestedFormat,
  sendFile,
  prettyTitle,
  fmt,
};
