/**
 * Complaints no longer have a priority (students never chose one; every new complaint was "medium").
 * `down` adds the column back as it was; the old values cannot be recovered, so every complaint is "medium".
 */
exports.up = async (knex) => {
  await knex.schema.alterTable('complaints', (t) => {
    t.dropColumn('priority');
  });
};

exports.down = async (knex) => {
  await knex.schema.alterTable('complaints', (t) => {
    t.enu('priority', ['low', 'medium', 'high']).notNullable().defaultTo('medium').after('description');
  });
};
