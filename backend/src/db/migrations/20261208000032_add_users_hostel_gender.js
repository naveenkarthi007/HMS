/**
 * The hostel side (boys' = male, girls' = female hostels) a mess manager or caretaker works on.
 * Chosen by the org admin, separate from the person's own gender. NULL for every other role.
 */
exports.up = async (knex) => {
  await knex.schema.alterTable('users', (t) => {
    t.enu('hostel_gender', ['male', 'female']).nullable().after('gender');
  });
  await knex.raw(
    "UPDATE users SET hostel_gender = COALESCE(gender, 'male') WHERE role IN ('mess_manager', 'caretaker')",
  );
};

exports.down = async (knex) => {
  await knex.schema.alterTable('users', (t) => {
    t.dropColumn('hostel_gender');
  });
};
