/**
 * API test for Excel / PDF exports: every module's `GET /<resource>/export?format=xlsx|pdf` and the super admin's
 * complete organisation report `GET /dashboard/platform/export?organisationId=&format=`.
 *
 * Read-only apart from one audit-log row per organisation report; still, run it against the SCRATCH database:
 *   DB_NAME=hms_audit_test PORT=5055 node backend/src/server.js
 *   HMS_TEST_PASSWORD=<seed password> node scripts/test-exports.js [baseUrl]
 * baseUrl defaults to http://localhost:5055; Origin defaults to http://localhost:5174 (override: HMS_TEST_ORIGIN).
 * Expects the demo seed (super@hms.dev, admin@git.edu).
 */
const path = require('path');
const ExcelJS = require(path.join(__dirname, '../backend/node_modules/exceljs'));

const BASE = `${(process.argv[2] || 'http://localhost:5055').replace(/\/+$/, '')}/hostel/api/v1`;
const ORIGIN = process.env.HMS_TEST_ORIGIN || 'http://localhost:5174';
const PASSWORD = process.env.HMS_TEST_PASSWORD;
if (!PASSWORD) {
  console.error('Set HMS_TEST_PASSWORD to the demo seed password.');
  process.exit(1);
}

let passed = 0;
let failed = 0;
function check(name, condition, detail = '') {
  if (condition) {
    passed += 1;
    console.log(`  ok   ${name}`);
  } else {
    failed += 1;
    console.log(`  FAIL ${name}${detail ? ` (${detail})` : ''}`);
  }
}

class Client {
  constructor() {
    this.cookies = new Map();
    this.headers = {};
  }

  async raw(method, url, body) {
    const res = await fetch(`${BASE}${url}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        Origin: ORIGIN,
        Cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '),
        ...this.headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const cookie of res.headers.getSetCookie?.() ?? []) {
      const [pair] = cookie.split(';');
      const idx = pair.indexOf('=');
      this.cookies.set(pair.slice(0, idx), pair.slice(idx + 1));
    }
    return res;
  }

  async json(method, url, body) {
    const res = await this.raw(method, url, body);
    return { status: res.status, body: await res.json().catch(() => null) };
  }

  async login(email) {
    const res = await this.json('POST', '/auth/login', { email, password: PASSWORD });
    if (res.status !== 200) throw new Error(`login ${email}: ${res.status} ${JSON.stringify(res.body)}`);
    return this;
  }

  /** Downloads a file: status, headers that matter and the bytes. */
  async file(url) {
    const res = await this.raw('GET', url);
    const buffer = Buffer.from(await res.arrayBuffer());
    return {
      status: res.status,
      type: res.headers.get('content-type') || '',
      disposition: res.headers.get('content-disposition') || '',
      rows: Number(res.headers.get('x-row-count')),
      buffer,
    };
  }
}

async function readWorkbook(buffer) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  return workbook;
}

const isPdf = (b) => b.subarray(0, 5).toString() === '%PDF-';
const pdfPages = (b) => (b.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
const month = new Date().toISOString().slice(0, 7);

const MODULE_EXPORTS = [
  '/hostels/export',
  '/rooms/export',
  '/students/export',
  '/wardens/export',
  '/hostel-managers/export',
  '/mess-managers/export',
  '/caretakers/export',
  '/allocations/export',
  '/applications/export',
  '/complaints/export',
  '/leaves/export',
  '/outings/export',
  '/notices/export',
  '/attendance/export',
  `/mess/export?month=${month}&gender=male`,
];
const withFormat = (url, format) => `${url}${url.includes('?') ? '&' : '?'}format=${format}`;

async function main() {
  const admin = await new Client().login('admin@git.edu');
  const superAdmin = await new Client().login('super@hms.dev');

  console.log('Module exports (org admin, GIT)');
  for (const url of MODULE_EXPORTS) {
    const xlsx = await admin.file(withFormat(url, 'xlsx'));
    const okX = xlsx.status === 200 && xlsx.type.includes('spreadsheetml') && /\.xlsx"/.test(xlsx.disposition);
    let sheetRows = -1;
    let header = '';
    if (okX) {
      const sheet = (await readWorkbook(xlsx.buffer)).worksheets[0];
      sheetRows = sheet.rowCount - 1;
      header = String(sheet.getRow(1).getCell(1).value);
    }
    check(`${url} → Excel`, okX && sheetRows === xlsx.rows && /^[A-Z]/.test(header), `${xlsx.status} rows ${sheetRows}/${xlsx.rows} header "${header}"`);

    const pdf = await admin.file(withFormat(url, 'pdf'));
    check(
      `${url} → PDF`,
      pdf.status === 200 && pdf.type.includes('application/pdf') && isPdf(pdf.buffer) && pdfPages(pdf.buffer) >= 1 && pdf.rows === xlsx.rows,
      `${pdf.status} ${pdf.type} pages ${pdfPages(pdf.buffer)}`,
    );
  }

  const csv = await admin.file('/students/export');
  check('no format still gives CSV', csv.status === 200 && csv.type.includes('text/csv') && csv.buffer.toString('utf8').includes('register_no'));
  const bad = await admin.file('/students/export?format=doc');
  check('unknown format is refused', bad.status === 400 && JSON.parse(bad.buffer.toString()).error?.code === 'INVALID_FORMAT', bad.buffer.toString().slice(0, 120));

  console.log('Students export is the same in Excel and CSV');
  const students = await readWorkbook((await admin.file('/students/export?format=xlsx')).buffer);
  const csvLines = csv.buffer.toString('utf8').trim().split(/\r\n/).length - 1;
  check('Excel students rows = CSV rows', students.worksheets[0].rowCount - 1 === csvLines, `${students.worksheets[0].rowCount - 1} vs ${csvLines}`);
  check('Excel header row is frozen', students.worksheets[0].views?.[0]?.state === 'frozen');
  check('Excel header is readable', students.worksheets[0].getRow(1).values.includes('Register no'));

  console.log('Super admin: organisation report');
  const orgs = (await superAdmin.json('GET', '/organisations?limit=100')).body.data;
  const git = orgs.find((o) => o.code === 'GIT');
  check('found GIT', Boolean(git));

  const report = await superAdmin.file(`/dashboard/platform/export?organisationId=${git.id}&format=xlsx`);
  check('report Excel downloads', report.status === 200 && report.type.includes('spreadsheetml'), `${report.status} ${report.buffer.toString().slice(0, 150)}`);
  const wb = await readWorkbook(report.buffer);
  const names = wb.worksheets.map((s) => s.name);
  const expected = [
    'Overview', 'Org admins', 'Hostel managers', 'Wardens', 'Mess managers', 'Caretakers', 'Hostels', 'Rooms', 'Students',
    'Hostel applications', 'Allocations', 'Outings', 'Leaves', 'Complaints', 'Attendance', 'Notices', 'Mess menu',
  ];
  check('report has every section as a sheet', JSON.stringify(names) === JSON.stringify(expected), names.join(', '));
  const overview = wb.getWorksheet('Overview');
  const item = (label) => overview.getRows(2, overview.rowCount - 1).find((r) => r.getCell(1).value === label)?.getCell(2).value;
  check('overview names the organisation', item('Organisation') === git.name);
  check('overview lists role switches per side', item('Role: Caretaker (Girls)') === 'On' && item('Role: Warden (Boys)') === 'On');

  const adminStudents = (await admin.file('/students/export?format=xlsx')).rows;
  check('report Students = org admin Students export', wb.getWorksheet('Students').rowCount - 1 === adminStudents);
  check('overview student count matches', Number(item('Students')) === adminStudents);
  const adminRooms = (await admin.file('/rooms/export?format=xlsx')).rows;
  check('report Rooms = org admin Rooms export', wb.getWorksheet('Rooms').rowCount - 1 === adminRooms);
  check('report caretakers include assignments column', wb.getWorksheet('Caretakers').getRow(1).values.includes('Assignments'));
  check('report has mess menus', wb.getWorksheet('Mess menu').rowCount > 1);

  const reportPdf = await superAdmin.file(`/dashboard/platform/export?organisationId=${git.id}&format=pdf`);
  check('report PDF downloads', reportPdf.status === 200 && isPdf(reportPdf.buffer), `${reportPdf.status}`);
  check('report PDF has a page per section at least', pdfPages(reportPdf.buffer) >= expected.length, `${pdfPages(reportPdf.buffer)} pages`);
  check('report file named after the organisation', /GIT-complete-report-\d{4}-\d{2}-\d{2}\.pdf/.test(reportPdf.disposition), reportPdf.disposition);

  const other = orgs.find((o) => o.code !== 'GIT');
  const otherReport = await readWorkbook((await superAdmin.file(`/dashboard/platform/export?organisationId=${other.id}&format=xlsx`)).buffer);
  const otherName = otherReport.getWorksheet('Overview').getRow(2).getCell(2).value;
  check('another organisation gets its own data', otherName === other.name, otherName);

  check('org admin cannot use the report', (await admin.file(`/dashboard/platform/export?organisationId=${git.id}&format=xlsx`)).status === 403);
  check('missing format is refused', (await superAdmin.file(`/dashboard/platform/export?organisationId=${git.id}`)).status === 400);
  check('unknown organisation is 404', (await superAdmin.file('/dashboard/platform/export?organisationId=999999&format=pdf')).status === 404);

  const audit = await superAdmin.json('GET', '/audit-logs?limit=20');
  const logged = (audit.body?.data ?? []).some((a) => a.action === 'export' && a.entity === 'organisation');
  check('report is written to audit logs', logged, `${audit.status}`);

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
