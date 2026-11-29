/**
 * Lets an organisation open or close first-year hostel booking.
 * While closed, students cannot submit new applications (pending ones can still be reviewed).
 */
exports.up = (knex) =>
  knex.schema.alterTable('organisations', (t) => {
    t.boolean('applications_open').notNullable().defaultTo(true).after('is_active');
  });

exports.down = (knex) =>
  knex.schema.alterTable('organisations', (t) => {
    t.dropColumn('applications_open');
  });
