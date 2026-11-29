/**
 * Hostel booking opens separately for boys and girls (each hostel manager controls their own).
 * Replaces organisations.applications_open with one flag per gender.
 */
exports.up = async (knex) => {
  await knex.schema.alterTable('organisations', (t) => {
    t.boolean('applications_open_male').notNullable().defaultTo(true).after('is_active');
    t.boolean('applications_open_female').notNullable().defaultTo(true).after('applications_open_male');
  });
  await knex.raw(
    'UPDATE organisations SET applications_open_male = applications_open, applications_open_female = applications_open',
  );
  await knex.schema.alterTable('organisations', (t) => {
    t.dropColumn('applications_open');
  });
};

exports.down = async (knex) => {
  await knex.schema.alterTable('organisations', (t) => {
    t.boolean('applications_open').notNullable().defaultTo(true).after('is_active');
  });
  await knex.raw('UPDATE organisations SET applications_open = (applications_open_male AND applications_open_female)');
  await knex.schema.alterTable('organisations', (t) => {
    t.dropColumn('applications_open_male');
    t.dropColumn('applications_open_female');
  });
};
