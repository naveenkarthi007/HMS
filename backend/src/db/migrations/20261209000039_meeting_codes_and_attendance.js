const { tableDefaults } = require('../helpers');

/**
 * Meeting OTPs set by the organiser, and attendance by OTP:
 *  - meetings: the start and end codes (encrypted + HMAC), and when photos were last submitted;
 *  - meeting_attendance: each invitee's successful start / end check-in, and wrong tries (for a short lock-out);
 *  - meeting_otps (system-generated codes, never used in production) is dropped.
 * Existing meetings get random codes so they keep working; org admin meetings are approved (no review).
 */
exports.up = async (knex) => {
  // Loaded here, not at the top: it needs the app's encryption key from the environment.
  const { randomCode, codeColumns } = require('../../modules/meetings/codes');

  await knex.schema.alterTable('meetings', (t) => {
    t.string('start_code_encrypted', 255).nullable().after('requires_proof');
    t.string('start_code_hmac', 64).nullable().after('start_code_encrypted');
    t.string('end_code_encrypted', 255).nullable().after('start_code_hmac');
    t.string('end_code_hmac', 64).nullable().after('end_code_encrypted');
    t.datetime('photos_submitted_at').nullable().after('ended_by');
  });

  const meetings = await knex('meetings').select('id');
  for (const { id } of meetings) {
    await knex('meetings')
      .where({ id })
      .update(codeColumns(id, randomCode(), randomCode()));
  }
  await knex('meetings').where({ requires_proof: false }).update({ review_status: 'approved' });

  await knex.schema.createTable('meeting_attendance', (t) => {
    tableDefaults(t);
    t.bigIncrements('id');
    t.bigInteger('organisation_id').unsigned().notNullable();
    t.bigInteger('meeting_id').unsigned().notNullable();
    t.bigInteger('user_id').unsigned().notNullable();
    t.datetime('started_at').nullable();
    t.datetime('ended_at').nullable();
    t.tinyint('start_failures').unsigned().notNullable().defaultTo(0);
    t.tinyint('end_failures').unsigned().notNullable().defaultTo(0);
    t.datetime('last_failed_at').nullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());

    t.unique(['meeting_id', 'user_id'], 'uq_meeting_attendance_meeting_user');
    t.index(['user_id'], 'idx_meeting_attendance_user');
    t.foreign('meeting_id', 'fk_meeting_attendance_meeting').references('id').inTable('meetings').onDelete('CASCADE');
    t.foreign('organisation_id', 'fk_meeting_attendance_org')
      .references('id')
      .inTable('organisations')
      .onDelete('CASCADE');
    t.foreign('user_id', 'fk_meeting_attendance_user').references('id').inTable('users').onDelete('CASCADE');
  });

  await knex.schema.dropTableIfExists('meeting_otps');
};

exports.down = async (knex) => {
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
  await knex.schema.dropTableIfExists('meeting_attendance');
  await knex('meetings')
    .where({ requires_proof: false, review_status: 'approved' })
    .update({ review_status: 'not_submitted' });
  await knex.schema.alterTable('meetings', (t) => {
    t.dropColumns(
      'start_code_encrypted',
      'start_code_hmac',
      'end_code_encrypted',
      'end_code_hmac',
      'photos_submitted_at',
    );
  });
};
