/**
 * The one PDF design every export in the app uses (pdfmake): a formal report with dark text on a
 * white or light background.
 *
 * Every page has the organisation's header (logo, name in upper-case serif, contact details; on the
 * right the report type, who or what it is about, and when it was generated) and a footer (organisation
 * name, "Page X of N"). The branding comes from the organisation's own row, so nothing about a
 * particular organisation is written here.
 *
 * Sections flow one after another under numbered headings ("1. STUDENT PROFILE"). A heading moves to
 * the next page rather than sit alone at the foot of one, and table column headers repeat on every page.
 * Section kinds:
 *   - `summary: true`: item/value rows drawn as a two-pair-per-row details grid;
 *   - `stats: true`:   item/value rows drawn as one strip of figures under their labels;
 *   - otherwise a full-width table.
 * Values are shown readably (dates in words, `on_leave` → "On Leave", statuses coloured); Excel and CSV
 * keep the raw values.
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
  // PDF's built-in Times (no file needed), for the organisation name. It only has Latin-1 characters.
  Times: { normal: 'Times-Roman', bold: 'Times-Bold', italics: 'Times-Italic', bolditalics: 'Times-BoldItalic' },
});

const COLOR = {
  navy: '#0F2A4A',
  text: '#111827',
  muted: '#5B6675',
  headerFill: '#E6ECF3',
  labelFill: '#F1F4F8',
  zebra: '#F8FAFC',
  rule: '#CBD5E1',
  good: '#166534',
  warn: '#9A3412',
  bad: '#991B1B',
};

const MARGIN_X = 40;
const HEADER_TOP = 26;
const LOGO_SIZE = 76;
/** Top margin = header height; bottom margin = footer height. */
const PAGE_MARGINS = [MARGIN_X, 138, MARGIN_X, 50];
const CELL_PAD_X = 5;
const NBSP = String.fromCharCode(0xa0);
const CLOSING_NOTE =
  'This report is issued for institutional record purposes. The information shown reflects the records available at the time of generation.';

/** Page size, orientation and table font size for the widest table in the document. */
function pageFor(widest) {
  if (widest <= 6) return { pageSize: 'A4', pageOrientation: 'portrait', width: 595.28, fontSize: 9 };
  if (widest <= 10) return { pageSize: 'A4', pageOrientation: 'landscape', width: 841.89, fontSize: 8.5 };
  if (widest <= 13) return { pageSize: 'A4', pageOrientation: 'landscape', width: 841.89, fontSize: 8 };
  return { pageSize: 'A3', pageOrientation: 'landscape', width: 1190.55, fontSize: 8 };
}

const SMALL_WORDS = new Set(['of', 'and', 'the', 'in', 'at', 'by', 'for', 'a', 'an']);

/** `register_no` / `Date of birth` → `Register No.` / `Date of Birth`. */
function prettyHeader(h) {
  return String(h)
    .replace(/_/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((w, i) => {
      if (/^no$/i.test(w)) return 'No.';
      if (i > 0 && SMALL_WORDS.has(w.toLowerCase())) return w.toLowerCase();
      if (/^[a-z]/.test(w)) return w.charAt(0).toUpperCase() + w.slice(1);
      return w;
    })
    .join(' ');
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function dateWords(y, m, d, short) {
  const month = MONTHS[Number(m) - 1];
  if (!month) return `${y}-${m}-${d}`;
  return `${d} ${short ? month.slice(0, 3) : month} ${y}`;
}

function time12(hh, mm) {
  const h = Number(hh);
  return `${h % 12 || 12}:${mm} ${h < 12 ? 'am' : 'pm'}`;
}

/** A cell as display text: dates in words, codes as words. */
function displayText(value, { short = false } = {}) {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return displayText(value.toISOString().slice(0, 16).replace('T', ' '), { short });
  const text = String(value).trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (m) return dateWords(m[1], m[2], m[3], short);
  m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::\d{2})?$/.exec(text);
  if (m) return `${dateWords(m[1], m[2], m[3], true)}, ${time12(m[4], m[5])}`;
  m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}) [–-] (\d{2}):(\d{2})$/.exec(text);
  if (m) return `${dateWords(m[1], m[2], m[3], true)}, ${time12(m[4], m[5])} – ${time12(m[6], m[7])}`;
  // One lower-case word or snake_case code (`male`, `on_leave`): shown as words. Free text has spaces
  // or capitals and is left alone; e-mail addresses and the like have other characters.
  if (/^[a-z]+(_[a-z]+)*$/.test(text)) {
    return text
      .split('_')
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
  }
  return text;
}

const GOOD = new Set([
  'present',
  'active',
  'approved',
  'resolved',
  'completed',
  'returned',
  'allocated',
  'attended',
  'yes',
]);
const WARN = new Set(['on leave', 'pending', 'in progress', 'open', 'upcoming', 'scheduled', 'late', 'partial']);
const BAD = new Set(['absent', 'rejected', 'cancelled', 'inactive', 'overdue', 'missed', 'not attended', 'escalated']);

/** Status words in their colour (bold); everything else plain. */
function statusStyle(text) {
  const key = text.toLowerCase();
  if (GOOD.has(key)) return { color: COLOR.good, bold: true };
  if (WARN.has(key)) return { color: COLOR.warn, bold: true };
  if (BAD.has(key)) return { color: COLOR.bad, bold: true };
  return {};
}

const isNumeric = (text) => /^-?\d+(\.\d+)?%?$/.test(text);

/** "09 December 2026, 4:56 pm IST" in the institutes' time zone. */
function generatedAt(now = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-IN', {
      timeZone: env.APP_TIMEZONE,
      day: '2-digit',
      month: 'long',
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

/** The report date as 10.12.2026, in the app's time zone. */
function reportDate(now = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-IN', { timeZone: env.APP_TIMEZONE, day: '2-digit', month: '2-digit', year: 'numeric' })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  return `${parts.day}.${parts.month}.${parts.year}`;
}

/**
 * The organisation's name, details and logo. Only PNG and JPEG logos can be embedded (pdfmake);
 * without one (or with a WebP one) the header shows an initials mark in its place.
 */
async function loadBranding(organisationId) {
  const fallback = { name: 'Hostel Management', address: null, contact: [], logo: null };
  if (!organisationId) return fallback;
  const [rows] = await pool.query(
    'SELECT name, code, address, contact_email, contact_phone, logo, logo_mime FROM organisations WHERE id = ?',
    [organisationId],
  );
  const org = rows[0];
  if (!org) return fallback;
  const embeddable = org.logo && ['image/png', 'image/jpeg'].includes(org.logo_mime);
  return {
    name: org.name,
    code: org.code,
    address: org.address || null,
    // The phone number never breaks across lines (non-breaking spaces).
    contact: [org.contact_email, org.contact_phone?.replace(/ /g, NBSP)].filter(Boolean),
    logo: embeddable ? `data:${org.logo_mime};base64,${Buffer.from(org.logo).toString('base64')}` : null,
  };
}

/** Up to two initials of the organisation's name. */
function initials(name) {
  const words = String(name || '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w && !/^(of|and|the|for|&)$/i.test(w));
  return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] || 'H').slice(0, 2)).toUpperCase();
}

/** The logo, or an initials mark (navy on light) where there is none. */
function logoBlock(branding) {
  if (branding.logo) return { image: 'logo', fit: [LOGO_SIZE, LOGO_SIZE], width: LOGO_SIZE };
  return {
    width: LOGO_SIZE,
    table: {
      widths: [LOGO_SIZE - 2 * CELL_PAD_X - 1.5],
      body: [
        [
          {
            text: initials(branding.name),
            color: COLOR.navy,
            bold: true,
            fontSize: 26,
            alignment: 'center',
            fillColor: COLOR.headerFill,
            margin: [0, 19, 0, 19],
          },
        ],
      ],
    },
    layout: {
      hLineWidth: () => 1.5,
      vLineWidth: () => 1.5,
      hLineColor: () => COLOR.navy,
      vLineColor: () => COLOR.navy,
    },
  };
}

/** Built-in Times has Latin-1 only; other scripts use Roboto. */
const serifSafe = (text) => /^[\x20-\x7E\xA0-\xFF]*$/.test(text);

/** Times-Bold glyph widths (per 1000 em, from the standard font metrics) for an upper-case name. */
const TIMES_BOLD_WIDTHS = {
  A: 722,
  B: 667,
  C: 722,
  D: 722,
  E: 667,
  F: 611,
  G: 778,
  H: 778,
  I: 389,
  J: 500,
  K: 778,
  L: 667,
  M: 944,
  N: 722,
  O: 778,
  P: 611,
  Q: 778,
  R: 722,
  S: 556,
  T: 667,
  U: 722,
  V: 722,
  W: 1000,
  X: 722,
  Y: 722,
  Z: 667,
  ' ': 250,
  '.': 250,
  ',': 250,
  '-': 333,
  "'": 333,
  '&': 833,
  '(': 333,
  ')': 333,
  '/': 278,
};
const textWidth = (text, size, serif) =>
  [...text].reduce((w, ch) => w + (serif ? (TIMES_BOLD_WIDTHS[ch] ?? (/[0-9]/.test(ch) ? 500 : 722)) : 680), 0) *
  (size / 1000);

/** Lines a name wraps to at this size (word by word, as pdfmake wraps it). */
function wrapCount(text, size, serif, width) {
  let lines = 1;
  let line = '';
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && textWidth(next, size, serif) > width) {
      lines += 1;
      line = word;
    } else line = next;
  }
  return lines;
}

const NAME_MAX = 26;

/**
 * Largest size (26 down to 12 pt) that keeps the organisation name on one straight line; a name too long
 * for that wraps at 12 pt rather than being cut off.
 */
function nameFit(text, serif, width) {
  for (let size = NAME_MAX; size >= 12; size -= 0.25) {
    if (textWidth(text, size, serif) <= width) return { text, size, lines: 1 };
  }
  return { text, size: 12, lines: wrapCount(text, 12, serif, width) };
}

/** Space between the logo and the organisation name. */
const NAME_GAP = 12;

function header(branding, { generated }) {
  const orgName = branding.name.toUpperCase();
  const serif = serifSafe(orgName);
  return (currentPage, pageCount, pageSize) => {
    const width = pageSize.width - 2 * MARGIN_X;
    // Room for the name: the page less the logo and the gap after it (1 pt spare for rounding).
    const fit = nameFit(orgName, serif, width - LOGO_SIZE - NAME_GAP - 1);
    return {
      margin: [MARGIN_X, HEADER_TOP, MARGIN_X, 0],
      stack: [
        {
          margin: [0, 10, 0, 0],
          columns: [
            logoBlock(branding),
            {
              width: '*',
              margin: [NAME_GAP, 0, 0, 0],
              stack: [
                {
                  text: fit.text,
                  font: serif ? 'Times' : 'Roboto',
                  fontSize: fit.size,
                  bold: true,
                  color: COLOR.navy,
                  lineHeight: 1,
                  // Centred on the logo's height.
                  margin: [0, Math.max(0, (LOGO_SIZE - fit.lines * fit.size * 1.15) / 2), 0, 0],
                },
              ],
            },
          ],
        },
        // The date sits at the right, below the logo row.
        {
          text: `Report on : ${generated}`,
          fontSize: 9,
          color: COLOR.muted,
          alignment: 'right',
          margin: [0, 4, 0, 0],
        },
      ],
    };
  };
}

function footer(branding) {
  return (currentPage, pageCount) => ({
    margin: [MARGIN_X, 16, MARGIN_X, 0],
    stack: [
      {
        margin: [0, 6, 0, 0],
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

/** Numbered, upper-case section heading with a rule under it (and the record count on the right). */
function sectionHeading(title, number, countText) {
  const label = `${number ? `${number}. ` : ''}${String(title).toUpperCase()}`;
  return {
    headlineLevel: 1,
    margin: [0, 4, 0, 6],
    stack: [
      {
        columns: [
          { text: label, bold: true, fontSize: 10.5, color: COLOR.navy, characterSpacing: 0.6, width: '*' },
          countText
            ? { text: countText, fontSize: 7.5, color: COLOR.muted, width: 'auto', margin: [0, 2, 0, 0] }
            : { text: '' },
        ],
      },
    ],
  };
}

/** Column widths that together fill the usable width, shared out by each column's longest value. */
function columnWidths(columns, texts, usable) {
  const weights = columns.map((c, ci) => {
    let longest = prettyHeader(c.header).length + 1;
    for (let i = 0; i < Math.min(texts.length, 500); i += 1) longest = Math.max(longest, texts[i][ci].length);
    // A long value wraps, so beyond ~40 characters it earns no more width.
    return Math.min(Math.max(longest, 4), 40);
  });
  const room = usable - columns.length * (2 * CELL_PAD_X + 0.5) - 0.5;
  const total = weights.reduce((a, b) => a + b, 0);
  const min = 28;
  let widths = weights.map((w) => Math.max(min, (room * w) / total));
  const over = widths.reduce((a, b) => a + b, 0) - room;
  if (over > 0) {
    // Taking the minimums pushed the total past the page: shrink the wide columns to fit.
    const flexible = widths.reduce((a, w) => a + (w > min ? w - min : 0), 0);
    widths = widths.map((w) => (w > min ? w - (over * (w - min)) / flexible : w));
  }
  return widths.map((w) => Math.floor(w * 100) / 100);
}

/** Light grid: thin grey lines, a navy rule under the header row, zebra body rows. */
function gridLayout(headerRows, { zebra = true } = {}) {
  return {
    hLineWidth: (i) => (i === headerRows && headerRows ? 1 : 0.5),
    vLineWidth: () => 0.5,
    hLineColor: (i) => (i === headerRows && headerRows ? COLOR.navy : COLOR.rule),
    vLineColor: () => COLOR.rule,
    paddingLeft: () => CELL_PAD_X,
    paddingRight: () => CELL_PAD_X,
    paddingTop: () => 4,
    paddingBottom: () => 4,
    fillColor: (i) => (zebra && i >= headerRows && (i - headerRows) % 2 === 1 ? COLOR.zebra : null),
  };
}

// A fresh node each time: pdfmake writes layout data into the nodes it draws.
const emptyNote = () => ({ text: 'No records found.', italics: true, color: COLOR.muted, margin: [0, 0, 0, 14] });

function dataSection({ title, columns, rows, hideCount = false }, { usable, fontSize, number }) {
  const countText = hideCount ? null : `${rows.length} record${rows.length === 1 ? '' : 's'}`;
  const heading = sectionHeading(title || 'Records', number, countText);
  if (!columns.length || !rows.length) return [{ ...heading, headlineLevel: 2 }, emptyNote()];
  const short = columns.length > 8;
  const texts = rows.map((row) => columns.map((c) => displayText(c.value(row), { short })));
  // A column whose filled cells are all numbers is centred, header included.
  const centred = columns.map((_, ci) => {
    const filled = texts.map((t) => t[ci]).filter(Boolean);
    return filled.length > 0 && filled.every(isNumeric);
  });
  return [
    heading,
    {
      margin: [0, 0, 0, 14],
      fontSize,
      table: {
        headerRows: 1,
        keepWithHeaderRows: 1,
        dontBreakRows: true,
        widths: columnWidths(columns, texts, usable),
        body: [
          columns.map((c, ci) => ({
            text: prettyHeader(c.header),
            bold: true,
            color: COLOR.navy,
            fillColor: COLOR.headerFill,
            alignment: centred[ci] ? 'center' : 'left',
          })),
          ...texts.map((cells) =>
            cells.map((text, ci) => ({ text, alignment: centred[ci] ? 'center' : 'left', ...statusStyle(text) })),
          ),
        ],
      },
      layout: gridLayout(1),
    },
  ];
}

/** Item/value pairs of a summary section, as display text. */
function pairsOf({ columns, rows }) {
  const [itemCol, valueCol] = columns;
  return rows.map((r) => [prettyHeader(itemCol.value(r)), valueCol ? displayText(valueCol.value(r)) : '']);
}

/** Item/value rows (profile, overview) as a details grid: two pairs to a row, labels on a light fill. */
function summarySection(section, { usable, fontSize, number }) {
  const heading = sectionHeading(section.title || 'Summary', number, null);
  const pairs = pairsOf(section);
  if (!pairs.length) return [{ ...heading, headlineLevel: 2 }, emptyNote()];
  const body = [];
  for (let i = 0; i < pairs.length; i += 2) {
    const cells = [];
    for (const pair of [pairs[i], pairs[i + 1]]) {
      if (pair) {
        const value = pair[1] || 'Not available';
        cells.push(
          { text: pair[0], bold: true, color: COLOR.navy, fillColor: COLOR.labelFill },
          { text: value, color: pair[1] ? COLOR.text : COLOR.muted, ...statusStyle(value) },
        );
      } else cells.push({ text: '', fillColor: COLOR.labelFill }, { text: '' });
    }
    body.push(cells);
  }
  const room = usable - 4 * (2 * CELL_PAD_X + 0.5) - 0.5;
  const labelWidth = Math.min(110, room * 0.17);
  const valueWidth = room / 2 - labelWidth;
  return [
    heading,
    {
      margin: [0, 0, 0, 14],
      fontSize,
      table: { dontBreakRows: true, widths: [labelWidth, valueWidth, labelWidth, valueWidth], body },
      layout: gridLayout(0, { zebra: false }),
    },
  ];
}

/** Item/value rows as one strip of figures: labels on a light header row, values centred below. */
function statsSection(section, { usable, fontSize, number }) {
  const heading = sectionHeading(section.title || 'Summary', number, null);
  const pairs = pairsOf(section);
  if (!pairs.length) return [{ ...heading, headlineLevel: 2 }, emptyNote()];
  return [
    heading,
    {
      margin: [0, 0, 0, 14],
      fontSize,
      unbreakable: true,
      table: {
        widths: pairs.map(() => (usable - pairs.length * (2 * CELL_PAD_X + 0.5)) / pairs.length),
        body: [
          pairs.map(([label]) => ({
            text: label,
            bold: true,
            color: COLOR.navy,
            fillColor: COLOR.headerFill,
            alignment: 'center',
          })),
          pairs.map(([, value]) => ({ text: value || '—', bold: true, fontSize: fontSize + 2, alignment: 'center' })),
        ],
      },
      layout: { ...gridLayout(1, { zebra: false }), paddingTop: () => 6, paddingBottom: () => 6 },
    },
  ];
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
 *   title: string,                       report type, e.g. 'Individual report' (shown upper-case)
 *   lines?: Array<string|{text, bold}>,  what it is about, under the title (e.g. name | role, register no.)
 *   subtitle?: string,                   shorthand for one plain line
 *   organisationId?: number|string,
 *   sections: Array<{ title, columns: Array<{header, value}>, rows: Array<any>, summary?: boolean, stats?: boolean }>,
 *   intro?: Array<any>,                  extra pdfmake content placed before the sections
 * }} doc
 * @returns {Promise<Buffer>}
 */
async function buildPdf({ title, lines, subtitle, sections, intro = [], organisationId, hideClosingNote = false }) {
  const branding = await loadBranding(organisationId);
  const widest = Math.max(0, ...sections.filter((s) => !s.summary && !s.stats).map((s) => s.columns.length));
  const page = pageFor(widest);
  const usable = page.width - 2 * MARGIN_X;
  const headLines = lines ?? (subtitle ? [subtitle] : []);
  const numbered = sections.length > 1;
  const content = [
    ...intro,
    ...sections.flatMap((s, i) => {
      const opts = { usable, fontSize: page.fontSize, number: numbered ? i + 1 : null };
      if (s.stats) return statsSection(s, opts);
      if (s.summary) return summarySection(s, opts);
      return dataSection(s, opts);
    }),
    ...(hideClosingNote
      ? []
      : [
          {
            unbreakable: true,
            margin: [0, 4, 0, 0],
            stack: [{ text: CLOSING_NOTE, italics: true, fontSize: 8, color: COLOR.muted, margin: [0, 6, 0, 0] }],
          },
        ]),
  ];
  const firstLine = headLines[0] && (typeof headLines[0] === 'string' ? headLines[0] : headLines[0].text);
  const build = (withLogo) => {
    const brand = withLogo ? branding : { ...branding, logo: null };
    return render({
      pageSize: page.pageSize,
      pageOrientation: page.pageOrientation,
      pageMargins: PAGE_MARGINS,
      info: {
        title: [title, firstLine].filter(Boolean).join(' — '),
        author: branding.name,
        subject: title,
        creator: 'Hostel Management',
      },
      defaultStyle: { font: 'Roboto', fontSize: page.fontSize, color: COLOR.text, lineHeight: 1.15 },
      ...(brand.logo ? { images: { logo: brand.logo } } : {}),
      header: header(brand, { generated: reportDate() }),
      footer: footer(brand),
      // A section heading with too little room under it for its table starts the next page instead.
      pageBreakBefore: (node) => {
        if (!node.headlineLevel || !node.startPosition) return false;
        const { pageInnerHeight, verticalRatio } = node.startPosition;
        // Level 1 needs room for a header row and a first row; level 2 (an empty section) only for its note.
        return pageInnerHeight * (1 - verticalRatio) < (node.headlineLevel === 1 ? 80 : 45);
      },
      content,
    });
  };
  if (!branding.logo) return build(false);
  try {
    return await build(true);
  } catch (err) {
    // A logo pdfkit cannot read must not stop the export: fall back to the initials mark.
    console.warn(`PDF logo for organisation ${organisationId} could not be embedded: ${err.message}`);
    return build(false);
  }
}

module.exports = { buildPdf, loadBranding, generatedAt, reportDate, initials, pageFor, displayText, prettyHeader };
