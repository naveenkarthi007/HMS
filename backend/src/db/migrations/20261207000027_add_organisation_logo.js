/**
 * Organisation logo, shown to that organisation's members (sidebar, top bar, sign-in screens).
 * Stored in the database (max 300 KB, PNG / JPEG / WebP only) so it needs no file storage or
 * extra Docker volume, and is served only to signed-in members of the organisation.
 */
exports.up = (knex) =>
  knex.schema.alterTable('organisations', (t) => {
    t.specificType('logo', 'MEDIUMBLOB').nullable().after('contact_phone');
    t.string('logo_mime', 32).nullable().after('logo');
    t.timestamp('logo_updated_at').nullable().after('logo_mime');
  });

exports.down = (knex) =>
  knex.schema.alterTable('organisations', (t) => {
    t.dropColumn('logo_updated_at');
    t.dropColumn('logo_mime');
    t.dropColumn('logo');
  });
