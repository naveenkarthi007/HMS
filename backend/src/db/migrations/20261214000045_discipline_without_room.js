/** An issue can be added for any student of the organisation, also one who has no room (so no hostel) right now. */
exports.up = (knex) =>
  knex.schema.alterTable('disciplinary_issues', (t) => {
    t.bigInteger('hostel_id').unsigned().nullable().alter({ alterType: false });
  });

/** Fails while issues without a hostel exist, rather than losing them. */
exports.down = (knex) =>
  knex.schema.alterTable('disciplinary_issues', (t) => {
    t.bigInteger('hostel_id').unsigned().notNullable().alter({ alterType: false });
  });
