/**
 * Role switches per hostel side. The super admin turns each organisation role on or off separately for boys' and
 * girls' hostels. Hostel managers and wardens stay on (nothing changes for existing organisations); mess managers
 * and caretakers keep the value of the single switch they had, on both sides.
 */
const NEW_COLUMNS = [
  ['boys_hostel_manager_enabled', true],
  ['girls_hostel_manager_enabled', true],
  ['warden_boys_enabled', true],
  ['warden_girls_enabled', true],
  ['mess_manager_boys_enabled', false],
  ['mess_manager_girls_enabled', false],
  ['caretaker_boys_enabled', false],
  ['caretaker_girls_enabled', false],
];

exports.up = async (knex) => {
  await knex.schema.alterTable('organisations', (t) => {
    let after = 'is_active';
    for (const [name, def] of NEW_COLUMNS) {
      t.boolean(name).notNullable().defaultTo(def).after(after);
      after = name;
    }
  });
  await knex.raw(`
    UPDATE organisations
       SET mess_manager_boys_enabled = mess_manager_enabled, mess_manager_girls_enabled = mess_manager_enabled,
           caretaker_boys_enabled = caretaker_enabled, caretaker_girls_enabled = caretaker_enabled`);
  await knex.schema.alterTable('organisations', (t) => {
    t.dropColumn('mess_manager_enabled');
    t.dropColumn('caretaker_enabled');
  });
};

exports.down = async (knex) => {
  await knex.schema.alterTable('organisations', (t) => {
    t.boolean('mess_manager_enabled').notNullable().defaultTo(false).after('is_active');
    t.boolean('caretaker_enabled').notNullable().defaultTo(false).after('mess_manager_enabled');
  });
  await knex.raw(`
    UPDATE organisations
       SET mess_manager_enabled = (mess_manager_boys_enabled OR mess_manager_girls_enabled),
           caretaker_enabled = (caretaker_boys_enabled OR caretaker_girls_enabled)`);
  await knex.schema.alterTable('organisations', (t) => {
    for (const [name] of NEW_COLUMNS) t.dropColumn(name);
  });
};
