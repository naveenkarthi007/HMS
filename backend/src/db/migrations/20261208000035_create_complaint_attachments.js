const { tableDefaults } = require('../helpers');

/**
 * Image / PDF attachments uploaded with a complaint (0 to 5 files, max 25 MB each).
 * Stored in the database so no local/ephemeral disk storage is needed and access is
 * enforced through the complaint's role/organisation scope.
 */
exports.up = (knex) =>
  knex.schema.createTable('complaint_attachments', (t) => {
    tableDefaults(t);
    t.bigIncrements('id');
    t.bigInteger('organisation_id').unsigned().notNullable();
    t.bigInteger('complaint_id').unsigned().notNullable();
    t.string('file_name', 255).notNullable();
    t.string('mime_type', 64).notNullable();
    t.integer('file_size').unsigned().notNullable();
    t.specificType('data', 'LONGBLOB').notNullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());

    t.index(['complaint_id'], 'idx_complaint_attachments_complaint');
    t.index(['organisation_id'], 'idx_complaint_attachments_org');
    t.foreign('complaint_id', 'fk_complaint_attachments_complaint')
      .references('id')
      .inTable('complaints')
      .onDelete('CASCADE');
    t.foreign('organisation_id', 'fk_complaint_attachments_org')
      .references('id')
      .inTable('organisations')
      .onDelete('CASCADE');
  });

exports.down = (knex) => knex.schema.dropTableIfExists('complaint_attachments');
