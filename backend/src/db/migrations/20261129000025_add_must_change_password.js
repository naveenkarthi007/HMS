/**
 * Accounts whose password was set by someone else (admin create, admin reset, CSV import default
 * password) must choose their own password at the next sign-in.
 *
 * Existing student accounts were all created by admins and students could not change their
 * password, so many share an import default. They are flagged now and set a new password once.
 */
exports.up = async (knex) => {
  await knex.schema.alterTable('users', (t) => {
    t.boolean('must_change_password').notNullable().defaultTo(false).after('password_hash');
    t.timestamp('password_changed_at').nullable().after('must_change_password');
  });
  await knex('users').where({ role: 'student' }).update({ must_change_password: true });
};

exports.down = async (knex) => {
  await knex.schema.alterTable('users', (t) => {
    t.dropColumn('password_changed_at');
    t.dropColumn('must_change_password');
  });
};
