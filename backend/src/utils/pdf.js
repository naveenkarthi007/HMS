/**
 * The one PDF design every export in the app uses (pdfmake).
 *
 * Every page has the organisation's header (logo, name, contact details, report title and the time it
 * was generated) and a footer (organisation name, "Page X of N"). The branding comes from the
 * organisation's own row, so nothing about a particular organisation is written here.
 *
 * Sections flow one after another. Each one is a full-width table whose first two rows (section title
 * and column headers) repeat on every page it spans, so a heading is never left alone at the foot of
 * a page. Item/value sections (`summary: true`) are drawn as a two-pair-per-row details grid.
 */
// pdfmake 0.2.x: its pdfkit fork is CommonJS, so it loads on Node 20 (0.3.x needs fontkit 3, ESM-only).
const PdfPrinter = require('pdfmake');
const robotoVfs = require('pdfmake/build/vfs_fonts');
const { pool } = require('../config/db');
const env = require('../config/env');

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

const COLOR = {
  accent: '#1E3A8A',
  accentSoft: '#EEF2FF',
  headerFill: '#E2E8F0',
  zebra: '#F8FAFC',
  rule: '#CBD5E1',
  text: '#0F172A',
  muted: '#64748B',
};

const MARGIN_X = 36;
const HEADER_TOP = 22;
const LOGO_SIZE = 46;
/** Top margin = header height; bottom margin = footer height. */
const PAGE_MARGINS = [MARGIN_X, HEADER_TOP + LOGO_SIZE + 22, MARGIN_X, 46];
const CELL_PAD_X = 4;
const NBSP = String.fromCharCode(0xa0);

/** Page size, orientation and table font size for the widest table in the document. */
function pageFor(widest) {
  if (widest <= 6) return { pageSize: 'A4', pageOrientation: 'portrait', width: 595.28, fontSize: 9 };
  if (widest <= 10) return { pageSize: 'A4', pageOrientation: 'landscape', width: 841.89, fontSize: 8.5 };
  if (widest <= 13) return { pageSize: 'A4', pageOrientation: 'landscape', width: 841.89, fontSize: 8 };
  return { pageSize: 'A3', pageOrientation: 'landscape', width: 1190.55, fontSize: 8 };
}

/** `register_no` → `Register no`. */
const prettyHeader = (h) => {
  const text = String(h).replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** A cell as plain text. */
function cellText(value) {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 16).replace('T', ' ');
  return String(value);
}

/** "09 Dec 2026, 3:02 pm IST" in the institutes' time zone. */
function generatedAt(now = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-IN', {
      timeZone: env.APP_TIMEZONE,
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      timeZoneName: 'short',
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  const period = String(parts.dayPeriod || '').toLowerCase();
  return `${parts.day} ${parts.month} ${parts.year}, ${parts.hour}:${parts.minute} ${period} ${parts.timeZoneName}`.replace(
    /\s+/g,
    ' ',
  );
}

/**
 * The organisation's name, details and logo. Only PNG and JPEG logos can be embedded (pdfmake);
 * any other (WebP) is left out and the header shows the initials badge instead.
 */
async function loadBranding(organisationId) {
  if (!organisationId) return { name: 'Hostel Management', details: [], logo: null };
  const [rows] = await pool.query(
    'SELECT name, code, address, contact_email, contact_phone, logo, logo_mime FROM organisations WHERE id = ?',
    [organisationId],
  );
  const org = rows[0];
  if (!org) return { name: 'Hostel Management', details: [], logo: null };
  const embeddable = org.logo && ['image/png', 'image/jpeg'].includes(org.logo_mime);
  return {
    name: org.name,
    code: org.code,
    // The phone number never breaks across lines (non-breaking spaces); the address may wrap.
    details: [org.address, org.contact_email, org.contact_phone?.replace(/ /g, NBSP)].filter(Boolean),
    logo: embeddable ? `data:${org.logo_mime};base64,${Buffer.from(org.logo).toString('base64')}` : null,
  };
}

/** Up to two initials of the organisation's name, for the badge shown when there is no usable logo. */
function initials(name) {
  const words = String(name || '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w && !/^(of|and|the|for|&)$/i.test(w));
  return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] || 'H').slice(0, 2)).toUpperCase();
}

function logoBlock(branding) {
  if (branding.logo) return { image: 'logo', fit: [LOGO_SIZE, LOGO_SIZE], width: LOGO_SIZE };
  return {
    width: LOGO_SIZE,
    table: {
      widths: [LOGO_SIZE - 2 * CELL_PAD_X],
      body: [
        [
          {
            text: initials(branding.name),
            color: '#FFFFFF',
            bold: true,
            fontSize: 16,
            alignment: 'center',
            fillColor: COLOR.accent,
            margin: [0, 11, 0, 11],
          },
        ],
      ],
    },
    layout: 'noBorders',
  };
}

function header(branding, { title, subtitle, generated }) {
  return (currentPage, pageCount, pageSize) => ({
    margin: [MARGIN_X, HEADER_TOP, MARGIN_X, 0],
    stack: [
      {
        columns: [
          logoBlock(branding),
          {
            width: '*',
            margin: [10, 2, 10, 0],
            stack: [
              { text: branding.name, fontSize: 14, bold: true, color: COLOR.text },
              branding.details.length
                ? { text: branding.details.join('  ·  '), fontSize: 7.5, color: COLOR.muted, margin: [0, 3, 0, 0] }
                : { text: '' },
            ],
          },
          {
            width: Math.min(300, pageSize.width * 0.4),
            alignment: 'right',
            margin: [0, 2, 0, 0],
            stack: [
              { text: title, fontSize: 11, bold: true, color: COLOR.accent },
              subtitle ? { text: subtitle, fontSize: 8, color: COLOR.text, margin: [0, 2, 0, 0] } : { text: '' },
              { text: `Generated ${generated}`, fontSize: 7.5, color: COLOR.muted, margin: [0, 2, 0, 0] },
            ],
          },
        ],
      },
      {
        canvas: [
          {
            type: 'line',
            x1: 0,
            y1: 0,
            x2: pageSize.width - 2 * MARGIN_X,
            y2: 0,
            lineWidth: 1.5,
            lineColor: COLOR.accent,
          },
        ],
        margin: [0, 8, 0, 0],
      },
    ],
  });
}

function footer(branding) {
  return (currentPage, pageCount, pageSize) => ({
    margin: [MARGIN_X, 14, MARGIN_X, 0],
    stack: [
      {
        canvas: [
          {
            type: 'line',
            x1: 0,
            y1: 0,
            x2: pageSize.width - 2 * MARGIN_X,
            y2: 0,
            lineWidth: 0.5,
            lineColor: COLOR.rule,
          },
        ],
      },
      {
        margin: [0, 5, 0, 0],
        fontSize: 7.5,
        color: COLOR.muted,
        columns: [
          { text: branding.name, width: '*' },
          { text: `Page ${currentPage} of ${pageCount}`, width: 'auto', alignment: 'right' },
        ],
      },
    ],
  });
}

/** Column widths that together fill the usable width, shared out by each column's longest value. */
function columnWidths(columns, rows, usable) {
  const weights = columns.map((c) => {
    let longest = prettyHeader(c.header).length + 1;
    for (let i = 0; i < Math.min(rows.length, 500); i += 1) {
      // A long value wraps, so beyond ~40 characters it earns no more width.
      longest = Math.max(longest, cellText(c.value(rows[i])).length);
    }
    return Math.min(Math.max(longest, 4), 40);
  });
  const room = usable - columns.length * (2 * CELL_PAD_X + 0.5) - 0.5;
  const total = weights.reduce((a, b) => a + b, 0);
  const min = 26;
  let widths = weights.map((w) => Math.max(min, (room * w) / total));
  const over = widths.reduce((a, b) => a + b, 0) - room;
  if (over > 0) {
    // Taking the minimums pushed the total past the page: shrink the wide columns to fit.
    const flexible = widths.reduce((a, w) => a + (w > min ? w - min : 0), 0);
    widths = widths.map((w) => (w > min ? w - (over * (w - min)) / flexible : w));
  }
  return widths.map((w) => Math.floor(w * 100) / 100);
}

/** Lines and padding for a data table: tinted title row, shaded header, zebra body, light grid. */
function tableLayout(headerRows) {
  return {
    hLineWidth: (i, node) => (i === 0 || i === node.table.body.length ? 0.75 : i === headerRows ? 1 : 0.5),
    vLineWidth: (i, node) => (i === 0 || i === node.table.widths.length ? 0.75 : 0.5),
    hLineColor: (i) => (i === headerRows ? COLOR.accent : COLOR.rule),
    vLineColor: () => COLOR.rule,
    paddingLeft: () => CELL_PAD_X,
    paddingRight: () => CELL_PAD_X,
    paddingTop: (i) => (i === 0 ? 5 : 3),
    paddingBottom: (i) => (i === 0 ? 5 : 3),
    fillColor: (i) => (i >= headerRows && (i - headerRows) % 2 === 1 ? COLOR.zebra : null),
  };
}

/** The title row of a section: its name, and the record count on the right. */
function titleRow(title, span, countText) {
  return [
    {
      colSpan: span,
      fillColor: COLOR.accentSoft,
      columns: [
        { text: title, bold: true, fontSize: 10.5, color: COLOR.accent, width: '*' },
        countText
          ? { text: countText, fontSize: 8, color: COLOR.muted, width: 'auto', margin: [0, 2, 0, 0] }
          : { text: '' },
      ],
    },
    ...Array(span - 1).fill({}),
  ];
}

function dataSection({ title, columns, rows }, { usable, fontSize }) {
  const label = title || 'Records';
  const countText = `${rows.length} record${rows.length === 1 ? '' : 's'}`;
  if (!columns.length || !rows.length) {
    return {
      margin: [0, 0, 0, 14],
      table: {
        widths: ['*'],
        headerRows: 1,
        body: [titleRow(label, 1, countText), [{ text: 'No records', italics: true, color: COLOR.muted }]],
      },
      layout: tableLayout(1),
    };
  }
  return {
    margin: [0, 0, 0, 14],
    fontSize,
    table: {
      headerRows: 2,
      keepWithHeaderRows: 1,
      dontBreakRows: true,
      widths: columnWidths(columns, rows, usable),
      body: [
        titleRow(label, columns.length, countText),
        columns.map((c) => ({
          text: prettyHeader(c.header),
          bold: true,
          color: COLOR.text,
          fillColor: COLOR.headerFill,
        })),
        ...rows.map((row) => columns.map((c) => cellText(c.value(row)))),
      ],
    },
    layout: tableLayout(2),
  };
}

/** Item/value rows (profile, summaries) as a details grid: two pairs to a row, full width. */
function summarySection({ title, columns, rows }, { usable, fontSize }) {
  const [itemCol, valueCol] = columns;
  const pairs = rows.map((r) => [cellText(itemCol.value(r)), valueCol ? cellText(valueCol.value(r)) : '']);
  if (!pairs.length) return dataSection({ title, columns, rows }, { usable, fontSize });
  const body = [titleRow(title || 'Summary', 4)];
  for (let i = 0; i < pairs.length; i += 2) {
    const cells = [];
    for (const pair of [pairs[i], pairs[i + 1]]) {
      if (pair) cells.push({ text: pair[0], color: COLOR.muted }, { text: pair[1], color: COLOR.text, bold: true });
      else cells.push({ text: '' }, { text: '' });
    }
    body.push(cells);
  }
  const room = usable - 4 * (2 * CELL_PAD_X + 0.5) - 0.5;
  const labelWidth = Math.min(130, room * 0.18);
  const valueWidth = room / 2 - labelWidth;
  return {
    margin: [0, 0, 0, 14],
    fontSize,
    table: {
      headerRows: 1,
      keepWithHeaderRows: 1,
      dontBreakRows: true,
      widths: [labelWidth, valueWidth, labelWidth, valueWidth],
      body,
    },
    layout: {
      ...tableLayout(1),
      vLineWidth: (i, node) => (i === 0 || i === node.table.widths.length ? 0.75 : i === 2 ? 0.5 : 0),
      hLineColor: (i) => (i === 1 ? COLOR.accent : COLOR.rule),
      fillColor: (i) => (i >= 1 && (i - 1) % 2 === 1 ? COLOR.zebra : null),
    },
  };
}

function render(doc) {
  return new Promise((resolve, reject) => {
    const pdf = printer.createPdfKitDocument(doc);
    const chunks = [];
    pdf.on('data', (chunk) => chunks.push(chunk));
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    pdf.on('error', reject);
    pdf.end();
  });
}

/**
 * @param {{
 *   title: string, subtitle?: string, organisationId?: number|string,
 *   sections: Array<{ title, columns: Array<{header, value}>, rows: Array<any>, summary?: boolean }>,
 *   intro?: Array<any>,
 * }} doc  `intro`: extra pdfmake content placed before the sections.
 * @returns {Promise<Buffer>}
 */
async function buildPdf({ title, subtitle, sections, intro = [], organisationId }) {
  const branding = await loadBranding(organisationId);
  const widest = Math.max(0, ...sections.filter((s) => !s.summary).map((s) => s.columns.length));
  const page = pageFor(widest);
  const usable = page.width - 2 * MARGIN_X;
  const generated = generatedAt();
  const build = (withLogo) => {
    const brand = withLogo ? branding : { ...branding, logo: null };
    return render({
      pageSize: page.pageSize,
      pageOrientation: page.pageOrientation,
      pageMargins: PAGE_MARGINS,
      info: { title, author: branding.name, subject: subtitle || title, creator: 'Hostel Management' },
      defaultStyle: { font: 'Roboto', fontSize: page.fontSize, color: COLOR.text, lineHeight: 1.15 },
      ...(brand.logo ? { images: { logo: brand.logo } } : {}),
      header: header(brand, { title, subtitle, generated }),
      footer: footer(brand),
      content: [
        ...intro,
        ...sections.map((s) =>
          s.summary
            ? summarySection(s, { usable, fontSize: page.fontSize })
            : dataSection(s, { usable, fontSize: page.fontSize }),
        ),
      ],
    });
  };
  if (!branding.logo) return build(false);
  try {
    return await build(true);
  } catch (err) {
    // A logo pdfkit cannot read must not stop the export: fall back to the initials badge.
    console.warn(`PDF logo for organisation ${organisationId} could not be embedded: ${err.message}`);
    return build(false);
  }
}

module.exports = { buildPdf, loadBranding, generatedAt, initials, pageFor };
