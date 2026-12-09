const { tableDefaults } = require('../helpers');

/**
 * Proof for meetings run by wardens and hostel managers:
 *  - organisations: how long the start code lasts, and the end-code window around the scheduled end (minutes);
 *  - meetings: when it was really started / ended, and the review of its photos;
 *  - meeting_otps: start / end codes (encrypted for display to attendees, HMAC for checking);
 *  - meeting_photos: 3–5 photos per submission, stored in the database like complaint attachments.
 */
exports.up = async (knex) => {
  await knex.schema.alterTable('organisations', (t) => {
    t.smallint('meeting_start_otp_minutes').unsigned().notNullable().defaultTo(10);
    t.smallint('meeting_end_otp_before_minutes').unsigned().notNullable().defaultTo(5);
    t.smallint('meeting_end_otp_after_minutes').unsigned().notNullable().defaultTo(15);
  });

  await knex.schema.alterTable('meetings', (t) => {
    t.boolean('requires_proof').notNullable().defaultTo(false).after('organiser_role');
    t.datetime('started_at').nullable().after('requires_proof');
    t.bigInteger('started_by').unsigned().nullable().after('started_at');
    t.datetime('ended_at').nullable().after('started_by');
    t.bigInteger('ended_by').unsigned().nullable().after('ended_at');
    t.enu('review_status', ['not_submitted', 'pending', 'approved', 'rejected'])
      .notNullable()
      .defaultTo('not_submitted')
      .after('ended_by');
    t.bigInteger('reviewed_by').unsigned().nullable().after('review_status');
    t.datetime('reviewed_at').nullable().after('reviewed_by');
    t.string('rejection_reason', 500).nullable().after('reviewed_at');
    t.index(['organisation_id', 'review_status'], 'idx_meetings_org_review');
    t.foreign('started_by', 'fk_meetings_started_by').references('id').inTable('users').onDelete('SET NULL');
    t.foreign('ended_by', 'fk_meetings_ended_by').references('id').inTable('users').onDelete('SET NULL');
    t.foreign('reviewed_by', 'fk_meetings_reviewed_by').references('id').inTable('users').onDelete('SET NULL');
  });
  // Meetings already scheduled by wardens and hostel managers need proof too.
  await knex('meetings')
    .whereIn('organiser_role', ['warden', 'boys_hostel_manager', 'girls_hostel_manager'])
    .update({ requires_proof: true });

  await knex.schema.createTable('meeting_otps', (t) => {
    tableDefaults(t);
    t.bigIncrements('id');
    t.bigInteger('organisation_id').unsigned().notNullable();
    t.bigInteger('meeting_id').unsigned().notNullable();
    t.enu('purpose', ['start', 'end']).notNullable();
    t.string('code_encrypted', 255).notNullable();
    t.string('code_hmac', 64).notNullable();
    t.datetime('generated_at').notNullable();
    t.datetime('valid_from').notNullable();
    t.datetime('expires_at').notNullable();
    t.datetime('used_at').nullable();
    t.datetime('revoked_at').nullable();
    t.tinyint('attempts').unsigned().notNullable().defaultTo(0);
    t.bigInteger('generated_by').unsigned().nullable();

    t.index(['meeting_id', 'purpose'], 'idx_meeting_otps_meeting_purpose');
    t.foreign('meeting_id', 'fk_meeting_otps_meeting').references('id').inTable('meetings').onDelete('CASCADE');
    t.foreign('organisation_id', 'fk_meeting_otps_org').references('id').inTable('organisations').onDelete('CASCADE');
    t.foreign('generated_by', 'fk_meeting_otps_user').references('id').inTable('users').onDelete('SET NULL');
  });

  await knex.schema.createTable('meeting_photos', (t) => {
    tableDefaults(t);
    t.bigIncrements('id');
    t.bigInteger('organisation_id').unsigned().notNullable();
    t.bigInteger('meeting_id').unsigned().notNullable();
    t.string('file_name', 255).notNullable();
    t.string('mime_type', 64).notNullable();
    t.integer('file_size').unsigned().notNullable();
    t.specificType('data', 'LONGBLOB').notNullable();
    t.bigInteger('uploaded_by').unsigned().nullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());

    t.index(['meeting_id'], 'idx_meeting_photos_meeting');
    t.foreign('meeting_id', 'fk_meeting_photos_meeting').references('id').inTable('meetings').onDelete('CASCADE');
    t.foreign('organisation_id', 'fk_meeting_photos_org').references('id').inTable('organisations').onDelete('CASCADE');
    t.foreign('uploaded_by', 'fk_meeting_photos_user').references('id').inTable('users').onDelete('SET NULL');
  });
};

exports.down = async (knex) => {
  await knex.schema.dropTableIfExists('meeting_photos');
  await knex.schema.dropTableIfExists('meeting_otps');
  await knex.schema.alterTable('meetings', (t) => {
    t.dropForeign('started_by', 'fk_meetings_started_by');
    t.dropForeign('ended_by', 'fk_meetings_ended_by');
    t.dropForeign('reviewed_by', 'fk_meetings_reviewed_by');
    t.dropIndex(['organisation_id', 'review_status'], 'idx_meetings_org_review');
    t.dropColumns(
      'requires_proof',
      'started_at',
      'started_by',
      'ended_at',
      'ended_by',
      'review_status',
      'reviewed_by',
      'reviewed_at',
      'rejection_reason',
    );
  });
  await knex.schema.alterTable('organisations', (t) => {
    t.dropColumns('meeting_start_otp_minutes', 'meeting_end_otp_before_minutes', 'meeting_end_otp_after_minutes');
  });
};
