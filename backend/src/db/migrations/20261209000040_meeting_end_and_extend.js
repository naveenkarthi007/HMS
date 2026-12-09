/**
 * Ending a meeting early and extending it:
 *  - meetings.ended_at / ended_by (added in migration 38) now record the organiser ending the meeting;
 *  - original_ends_at keeps the first scheduled end once a meeting is extended; extended_at / extension_count
 *    record the latest extension (shown to participants).
 */
exports.up = async (knex) => {
  await knex.schema.alterTable('meetings', (t) => {
    t.datetime('original_ends_at').nullable().after('ends_at');
    t.datetime('extended_at').nullable().after('original_ends_at');
    t.tinyint('extension_count').unsigned().notNullable().defaultTo(0).after('extended_at');
  });
  // ended_at / started_at were filled by the earlier organiser-code flow (migration 38); clear them so old
  // meetings are not treated as ended by their organiser.
  await knex('meetings').update({ started_at: null, started_by: null, ended_at: null, ended_by: null });
};

exports.down = async (knex) => {
  await knex.schema.alterTable('meetings', (t) => {
    t.dropColumns('original_ends_at', 'extended_at', 'extension_count');
  });
};
