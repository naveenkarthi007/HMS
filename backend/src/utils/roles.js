const MANAGER_GENDER = {
  boys_hostel_manager: 'male',
  girls_hostel_manager: 'female',
};

const MANAGER_ROLES = Object.keys(MANAGER_GENDER);
const ADMIN_ROLES = ['org_admin', ...MANAGER_ROLES];
const STAFF_ROLES = [...ADMIN_ROLES, 'warden'];

/**
 * Optional staff roles. Each belongs to one organisation (users.organisation_id) and works only while the
 * super admin has enabled the role for that organisation (organisations.<column>).
 */
const MESS_MANAGER = 'mess_manager';
const CARETAKER = 'caretaker';
const ROLE_TOGGLE_COLUMN = {
  [MESS_MANAGER]: 'mess_manager_enabled',
  [CARETAKER]: 'caretaker_enabled',
};
const SUPPORT_ROLES = Object.keys(ROLE_TOGGLE_COLUMN);

function getManagedGender(user) {
  return MANAGER_GENDER[user?.role] || (user?.role === 'warden' ? user?.gender : null);
}

function isAdminRole(role) {
  return ADMIN_ROLES.includes(role);
}

/** Roles enabled for an organisation row that has the toggle columns (snake_case). */
function enabledSupportRoles(row) {
  return SUPPORT_ROLES.filter((role) => Boolean(row?.[ROLE_TOGGLE_COLUMN[role]]));
}

module.exports = {
  MANAGER_GENDER,
  MANAGER_ROLES,
  ADMIN_ROLES,
  STAFF_ROLES,
  MESS_MANAGER,
  CARETAKER,
  ROLE_TOGGLE_COLUMN,
  SUPPORT_ROLES,
  getManagedGender,
  isAdminRole,
  enabledSupportRoles,
};
