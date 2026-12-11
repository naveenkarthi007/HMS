const MANAGER_GENDER = {
  boys_hostel_manager: 'male',
  girls_hostel_manager: 'female',
};

const MANAGER_ROLES = Object.keys(MANAGER_GENDER);
const ADMIN_ROLES = ['org_admin', ...MANAGER_ROLES];
const STAFF_ROLES = [...ADMIN_ROLES, 'warden'];

/**
 * Staff roles that work on one hostel side (male = boys' hostels, female = girls' hostels): mess managers and
 * caretakers. Each belongs to one organisation (users.organisation_id); their side is users.hostel_gender.
 */
const MESS_MANAGER = 'mess_manager';
const CARETAKER = 'caretaker';
const SUPPORT_ROLES = [MESS_MANAGER, CARETAKER];

/** Gate staff of an organisation: one common role for boys' and girls' hostels, with no side or switch. */
const SECURITY = 'security';

const SIDES = ['male', 'female'];

/**
 * Per-organisation switches, set by the super admin: organisations.<column> for each role and hostel side.
 * A role works on a side only while its switch is on.
 */
const ROLE_SIDE_COLUMNS = {
  boys_hostel_manager: { male: 'boys_hostel_manager_enabled' },
  girls_hostel_manager: { female: 'girls_hostel_manager_enabled' },
  warden: { male: 'warden_boys_enabled', female: 'warden_girls_enabled' },
  [MESS_MANAGER]: { male: 'mess_manager_boys_enabled', female: 'mess_manager_girls_enabled' },
  [CARETAKER]: { male: 'caretaker_boys_enabled', female: 'caretaker_girls_enabled' },
};
const TOGGLE_ROLES = Object.keys(ROLE_SIDE_COLUMNS);
const ROLE_TOGGLE_COLUMNS = TOGGLE_ROLES.flatMap((role) => Object.values(ROLE_SIDE_COLUMNS[role]));

/** Comma-separated `o.<column>` list for SELECTs that need the switches. */
const toggleSelect = (alias = 'o') => ROLE_TOGGLE_COLUMNS.map((c) => `${alias}.${c}`).join(', ');

/** The hostel side a user works on (snake_case or camelCase row), or null when it has none. */
function roleSide(user) {
  if (!user) return null;
  if (MANAGER_GENDER[user.role]) return MANAGER_GENDER[user.role];
  if (user.role === 'warden') return user.gender || null;
  if (SUPPORT_ROLES.includes(user.role)) return user.hostel_gender || user.hostelGender || null;
  return null;
}

/**
 * Whether `role` is switched on for `side` in an organisation row holding the switch columns.
 * Roles without switches are always on; with no side given, any side being on is enough.
 */
function isRoleSideEnabled(org, role, side = null) {
  const columns = ROLE_SIDE_COLUMNS[role];
  if (!columns) return true;
  if (side) return Boolean(columns[side] && org?.[columns[side]]);
  return Object.values(columns).some((c) => Boolean(org?.[c]));
}

/** Whether a user row (role, gender/hostel_gender + the organisation's switch columns) may work right now. */
function isUserRoleEnabled(row) {
  return isRoleSideEnabled(row, row.role, roleSide(row));
}

/** `{ role: ['male', 'female'] }`: the sides each switchable role is on for in an organisation row. */
function enabledRoleSides(org) {
  return Object.fromEntries(
    TOGGLE_ROLES.map((role) => [role, SIDES.filter((side) => isRoleSideEnabled(org, role, side))]),
  );
}

/** Switchable roles that are on for at least one side. */
function enabledRoles(org) {
  return TOGGLE_ROLES.filter((role) => isRoleSideEnabled(org, role));
}

/** The side whose data a user is limited to: hostel managers, wardens (own gender) and the side-bound staff. */
function getManagedGender(user) {
  if (MANAGER_GENDER[user?.role]) return MANAGER_GENDER[user.role];
  if (user?.role === 'warden') return user?.gender;
  if (SUPPORT_ROLES.includes(user?.role)) return user.hostelGender || user.hostel_gender || null;
  return null;
}

function isAdminRole(role) {
  return ADMIN_ROLES.includes(role);
}

module.exports = {
  MANAGER_GENDER,
  MANAGER_ROLES,
  ADMIN_ROLES,
  STAFF_ROLES,
  MESS_MANAGER,
  CARETAKER,
  SUPPORT_ROLES,
  SECURITY,
  SIDES,
  ROLE_SIDE_COLUMNS,
  TOGGLE_ROLES,
  ROLE_TOGGLE_COLUMNS,
  toggleSelect,
  roleSide,
  isRoleSideEnabled,
  isUserRoleEnabled,
  enabledRoleSides,
  enabledRoles,
  getManagedGender,
  isAdminRole,
};
