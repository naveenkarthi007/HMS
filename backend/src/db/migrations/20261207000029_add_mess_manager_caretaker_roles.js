/**
 * Add the mess_manager and caretaker roles to users.role.
 * Like every other non-super-admin role they must belong to an organisation:
 * the existing CHECK chk_users_org_role already requires users.organisation_id for them.
 */
exports.up = async (knex) => {
  await knex.raw(
    "ALTER TABLE users MODIFY COLUMN role ENUM('super_admin', 'org_admin', 'boys_hostel_manager', 'girls_hostel_manager', 'warden', 'mess_manager', 'caretaker', 'student') NOT NULL",
  );
};

exports.down = async (knex) => {
  // Sessions, refresh tokens cascade; menu edits, complaint assignments and audit rows keep their data with a NULL user.
  await knex('users').whereIn('role', ['mess_manager', 'caretaker']).del();
  await knex.raw(
    "ALTER TABLE users MODIFY COLUMN role ENUM('super_admin', 'org_admin', 'boys_hostel_manager', 'girls_hostel_manager', 'warden', 'student') NOT NULL",
  );
};
