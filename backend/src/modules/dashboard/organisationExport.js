/**
 * Super admin: one file with everything about one organisation (Platform overview → Export organisation).
 *
 * Each section reuses its module's own export: the module's list query (run as that organisation's admin,
 * exactly like platform view) and the same columns as the module's Export button, so the rows match
 * what the org admin sees. Excel gets one sheet per section; PDF one heading per section.
 */
const { pool } = require('../../config/db');
const { EXPORT_LIMIT } = require('../../utils/pagination');
const { buildWorkbook, buildPdf, sendFile, fmt } = require('../../utils/exporter');
const { logAudit } = require('../audit/service');
const { ROLE_SIDE_COLUMNS } = require('../../utils/roles');
const organisations = require('../organisations/service');
const { createService } = require('../support-staff/service');
const supportStaff = require('../support-staff/controller');

/** [section title, module folder, list schema name] in report order; staff first, then hostel data. */
const MODULE_SECTIONS = [
  ['Hostel managers', 'hostel-managers', 'listManagersSchema'],
  ['Wardens', 'wardens', 'listWardensSchema'],
  ['Hostels', 'hostels', 'listHostelsSchema'],
  ['Rooms', 'rooms', 'listRoomsSchema'],
  ['Students', 'students', 'listStudentsSchema'],
  ['Hostel applications', 'applications', 'listApplicationsSchema'],
  ['Allocations', 'allocations', 'listAllocationsSchema'],
  ['Outings', 'outings', 'listOutingsSchema'],
  ['Leaves', 'leaves', 'listLeavesSchema'],
  ['Complaints', 'complaints', 'listComplaintsSchema'],
  ['Attendance', 'attendance', 'listAttendanceSchema'],
  ['Notices', 'notices', 'listNoticesSchema'],
];

const ROLE_LABELS = {
  boys_hostel_manager: 'Boys hostel manager',
  girls_hostel_manager: 'Girls hostel manager',
  warden: 'Warden',
  mess_manager: 'Mess manager',
  caretaker: 'Caretaker',
};
const SIDE_LABELS = { male: 'Boys', female: 'Girls' };

const ADMIN_COLUMNS = [
  { header: 'name', value: (a) => a.name },
  { header: 'email', value: (a) => a.email },
  { header: 'gender', value: (a) => a.gender },
  { header: 'phone', value: (a) => a.phone },
  { header: 'is_active', value: (a) => fmt.yesNo(a.isActive) },
  { header: 'last_login', value: (a) => fmt.dateTime(a.lastLoginAt) },
];

const MESS_COLUMNS = [
  { header: 'hostel_side', value: (m) => SIDE_LABELS[m.gender] ?? m.gender },
  { header: 'date', value: (m) => fmt.date(m.date) },
  { header: 'breakfast', value: (m) => m.breakfast },
  { header: 'lunch', value: (m) => m.lunch },
  { header: 'snacks', value: (m) => m.snacks },
  { header: 'dinner', value: (m) => m.dinner },
  { header: 'notes', value: (m) => m.notes },
];

const KEY_VALUE_COLUMNS = [
  { header: 'item', value: (r) => r.item },
  { header: 'value', value: (r) => r.value },
];

/** Rows of one module, as its Export button would produce them for this organisation. */
async function moduleRows(user, folder, schemaName) {
  const service = require(`../${folder}/service`);
  const schemas = require(`../${folder}/validation`);
  const query = schemas[schemaName].parse({});
  const { rows } = await service.list(user, { ...query, exportAll: true });
  return rows;
}

async function staffRows(user, role) {
  const schemas = require('../support-staff/validation');
  const { rows } = await createService(role).list(user, { ...schemas.listStaffSchema.parse({}), exportAll: true });
  return rows;
}

async function messMenus(organisationId) {
  const [rows] = await pool.query(
    `SELECT gender, date, breakfast, lunch, snacks, dinner, notes
       FROM mess_menus WHERE organisation_id = ? ORDER BY date, gender`,
    [organisationId],
  );
  return rows;
}

const count = (rows, test) => rows.filter(test).length;
const sum = (rows, key) => rows.reduce((total, r) => total + Number(r[key] || 0), 0);

/** Profile, role switches per side and headline counts, as item/value rows. */
function overviewRows(org, data) {
  const { rooms, students, complaints } = data;
  const beds = sum(rooms, 'capacity');
  const occupied = sum(rooms, 'occupied');
  const rows = [
    { item: 'Organisation', value: org.name },
    { item: 'Code', value: org.code },
    { item: 'Status', value: org.isActive ? 'Active' : 'Inactive' },
    { item: 'Contact email', value: org.contactEmail },
    { item: 'Contact phone', value: org.contactPhone },
    { item: 'Address', value: org.address },
    { item: 'Created', value: fmt.date(org.createdAt) },
  ];
  for (const [role, sides] of Object.entries(ROLE_SIDE_COLUMNS)) {
    for (const side of Object.keys(sides)) {
      const on = org.roleToggles?.[role]?.[side];
      rows.push({ item: `Role: ${ROLE_LABELS[role]} (${SIDE_LABELS[side]})`, value: on ? 'On' : 'Off' });
    }
  }
  rows.push(
    { item: 'Hostels', value: data.hostels.length },
    { item: 'Rooms', value: rooms.length },
    { item: 'Beds', value: beds },
    { item: 'Beds occupied', value: occupied },
    { item: 'Occupancy', value: beds ? `${Math.round((occupied / beds) * 100)}%` : '0%' },
    { item: 'Students', value: students.length },
    { item: 'Students (boys)', value: count(students, (s) => s.gender === 'male') },
    { item: 'Students (girls)', value: count(students, (s) => s.gender === 'female') },
    { item: 'Org admins', value: data.admins.length },
    { item: 'Hostel managers', value: data.managers.length },
    { item: 'Wardens', value: data.wardens.length },
    { item: 'Mess managers', value: data.messManagers.length },
    { item: 'Caretakers', value: data.caretakers.length },
    { item: 'Complaints', value: complaints.length },
    { item: 'Complaints open', value: count(complaints, (c) => !['resolved', 'closed'].includes(c.status)) },
  );
  return rows;
}

/**
 * GET /dashboard/platform/export?organisationId=&format=xlsx|pdf (super admin).
 */
async function exportOrganisation(req, res) {
  const { organisationId, format } = req.query;
  const org = await organisations.getById(organisationId);
  // Same identity platform view gives the super admin inside an organisation (middleware/authorize.js).
  const user = { ...req.user, role: 'org_admin', organisationId, platformView: true, realRole: 'super_admin' };

  const byFolder = {};
  for (const [, folder, schemaName] of MODULE_SECTIONS) {
    byFolder[folder] = await moduleRows(user, folder, schemaName);
  }
  const data = {
    admins: await organisations.listAdmins(organisationId),
    managers: byFolder['hostel-managers'],
    wardens: byFolder.wardens,
    messManagers: await staffRows(user, 'mess_manager'),
    caretakers: await staffRows(user, 'caretaker'),
    hostels: byFolder.hostels,
    rooms: byFolder.rooms,
    students: byFolder.students,
    complaints: byFolder.complaints,
  };

  const column = (folder) => require(`../${folder}/controller`).exportColumns;
  const sections = [
    { title: 'Overview', columns: KEY_VALUE_COLUMNS, rows: overviewRows(org, data), summary: true },
    { title: 'Org admins', columns: ADMIN_COLUMNS, rows: data.admins },
    ...MODULE_SECTIONS.slice(0, 2).map(([title, folder]) => ({
      title,
      columns: column(folder),
      rows: byFolder[folder],
    })),
    { title: 'Mess managers', columns: supportStaff.STAFF_COLUMNS, rows: data.messManagers },
    { title: 'Caretakers', columns: supportStaff.CARETAKER_COLUMNS, rows: data.caretakers },
    ...MODULE_SECTIONS.slice(2).map(([title, folder]) => ({ title, columns: column(folder), rows: byFolder[folder] })),
    { title: 'Mess menu', columns: MESS_COLUMNS, rows: await messMenus(organisationId) },
  ];

  // Exports stop at EXPORT_LIMIT rows per section; say so in the overview rather than cut silently.
  for (const section of sections.slice(1)) {
    if (section.rows.length >= EXPORT_LIMIT) {
      sections[0].rows.push({
        item: `Note: ${section.title}`,
        value: `Only the first ${EXPORT_LIMIT} rows are included; export this page with filters for the rest.`,
      });
    }
  }

  const title = 'Complete organisation report';
  const body =
    format === 'pdf'
      ? await buildPdf({ title, subtitle: `Organisation code ${org.code}`, organisationId, sections })
      : await buildWorkbook(sections);
  const rowCount = sections.slice(1).reduce((total, s) => total + s.rows.length, 0);

  await logAudit({
    organisationId,
    userId: req.user.id,
    action: 'export',
    entity: 'organisation',
    entityId: organisationId,
    meta: { format, sections: sections.length, rows: rowCount },
  });

  sendFile(res, { name: `${org.code}-complete-report`, format, body, rowCount });
}

module.exports = { exportOrganisation };
