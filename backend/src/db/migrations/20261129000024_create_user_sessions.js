/**
 * Server-side sign-in sessions.
 *
 * Every login creates one row; access tokens carry its id (`sid`) and are checked against it on
 * every request, so logout, deactivation, password resets and token-theft detection take effect
 * immediately instead of when the 15-minute access token expires.
 * Refresh tokens now belong to a session (rotation keeps the same session).
 *
 * Existing refresh tokens cannot be linked to a session, so they are removed: everyone signs in again once.
 */
const { tableDefaults } = require('../helpers');

exports.up = async (knex) => {
  await knex.schema.createTable('user_sessions', (t) => {
    tableDefaults(t);
    t.string('id', 36).primary();
    t.bigInteger('user_id').unsigned().notNullable();
    // Organisation a super admin is currently working in (platform view); null for everyone else.
    t.bigInteger('view_organisation_id').unsigned().nullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    t.timestamp('last_refreshed_at').nullable();
    // Absolute end of this sign-in, however often it is refreshed.
    t.timestamp('expires_at').notNullable();
    t.timestamp('revoked_at').nullable();
    t.string('revoke_reason', 40).nullable();

    t.index(['user_id', 'revoked_at'], 'idx_user_sessions_user');
    t.index(['expires_at'], 'idx_user_sessions_expires');
    t.foreign('user_id', 'fk_user_sessions_user').references('id').inTable('users').onDelete('CASCADE');
    t.foreign('view_organisation_id', 'fk_user_sessions_view_org')
      .references('id')
      .inTable('organisations')
      .onDelete('SET NULL');
  });

  await knex('refresh_tokens').del();
  await knex.schema.alterTable('refresh_tokens', (t) => {
    t.string('session_id', 36).notNullable().after('user_id');
    t.index(['session_id'], 'idx_refresh_tokens_session');
    t.index(['expires_at'], 'idx_refresh_tokens_expires');
    t.foreign('session_id', 'fk_refresh_tokens_session').references('id').inTable('user_sessions').onDelete('CASCADE');
  });
};

exports.down = async (knex) => {
  await knex('refresh_tokens').del();
  await knex.schema.alterTable('refresh_tokens', (t) => {
    t.dropForeign('session_id', 'fk_refresh_tokens_session');
    t.dropIndex(['session_id'], 'idx_refresh_tokens_session');
    t.dropIndex(['expires_at'], 'idx_refresh_tokens_expires');
    t.dropColumn('session_id');
  });
  await knex.schema.dropTableIfExists('user_sessions');
};
