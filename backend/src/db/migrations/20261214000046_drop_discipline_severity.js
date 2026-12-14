/** Disciplinary issues no longer say how serious they are. `down` brings the column back, every issue as medium. */
exports.up = (knex) =>
  knex.schema.alterTable('disciplinary_issues', (t) => {
    t.dropColumn('severity');
  });

exports.down = (knex) =>
  knex.schema.alterTable('disciplinary_issues', (t) => {
    t.enu('severity', ['low', 'medium', 'high']).notNullable().defaultTo('medium').after('category');
  });
