/**
 * Per-organisation switches, set by the super admin, for the optional staff roles.
 * Off by default: an organisation only gets mess managers / caretakers once the platform enables them.
 */
exports.up = async (knex) => {
  await knex.schema.alterTable('organisations', (t) => {
    t.boolean('mess_manager_enabled').notNullable().defaultTo(false).after('is_active');
    t.boolean('caretaker_enabled').notNullable().defaultTo(false).after('mess_manager_enabled');
  });
};

exports.down = async (knex) => {
  await knex.schema.alterTable('organisations', (t) => {
    t.dropColumn('caretaker_enabled');
    t.dropColumn('mess_manager_enabled');
  });
};
