/**
 * A visitor request no longer asks for the purpose or the planned times; check-in and check-out times stay.
 * Requests whose planned time had already passed are cancelled first, so dropping the times cannot make them
 * usable again.
 *
 * `down` brings the columns back, but not what was in them: purpose is blank and the times are estimated.
 */
exports.up = async (knex) => {
  await knex('visitor_requests')
    .whereIn('status', ['pending', 'approved'])
    .whereRaw('expected_departure < UTC_TIMESTAMP()')
    .update({ status: 'cancelled' });
  await knex.schema.alterTable('visitor_requests', (t) => {
    // Added first: the foreign key on organisation_id always has an index to use.
    t.index(['organisation_id', 'created_at'], 'idx_visit_org_created');
  });
  await knex.schema.alterTable('visitor_requests', (t) => {
    t.dropIndex(['organisation_id', 'expected_arrival'], 'idx_visit_org_arrival');
    t.dropColumn('purpose');
    t.dropColumn('expected_arrival');
    t.dropColumn('expected_departure');
  });
};

exports.down = async (knex) => {
  await knex.schema.alterTable('visitor_requests', (t) => {
    t.string('purpose', 500).notNullable().defaultTo('').after('relation');
    t.datetime('expected_arrival').nullable().after('purpose');
    t.datetime('expected_departure').nullable().after('expected_arrival');
  });
  await knex.raw(`
    UPDATE visitor_requests
       SET expected_arrival = COALESCE(checked_in_at, created_at),
           expected_departure = COALESCE(checked_out_at, COALESCE(checked_in_at, created_at) + INTERVAL 12 HOUR)`);
  await knex.raw(`
    ALTER TABLE visitor_requests
      MODIFY COLUMN purpose VARCHAR(500) NOT NULL,
      MODIFY COLUMN expected_arrival DATETIME NOT NULL,
      MODIFY COLUMN expected_departure DATETIME NOT NULL`);
  await knex.schema.alterTable('visitor_requests', (t) => {
    t.index(['organisation_id', 'expected_arrival'], 'idx_visit_org_arrival');
    t.dropIndex(['organisation_id', 'created_at'], 'idx_visit_org_created');
  });
};
