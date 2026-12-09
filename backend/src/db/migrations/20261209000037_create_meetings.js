const { tableDefaults, timestamps } = require('../helpers');

/**
 * Meetings scheduled inside an organisation, and who is invited to each.
 *
 * Organisers: the org admin (staff), a hostel manager (staff on their side) or a warden (students in their
 * hostels). Each meeting_audience row is one group or one person:
 *   role  — every user with `role` (on side `gender` when set), e.g. all wardens of the boys' hostels
 *   hostel / floor / year — students living in `hostel_id` (on `floor`, or in `year`)
 *   user  — one person
 * Groups are matched when the meeting is read, so people who join a group later see the meeting too.
 */
exports.up = async (knex) => {
  await knex.schema.createTable('meetings', (t) => {
    tableDefaults(t);
    t.bigIncrements('id');
    t.bigInteger('organisation_id').unsigned().notNullable();
    t.string('title', 150).notNullable();
    t.text('agenda').nullable();
    t.string('location', 150).nullable();
    // DATETIME (UTC), like notices: no 2038 limit.
    t.datetime('starts_at').notNullable();
    t.datetime('ends_at').notNullable();
    t.boolean('is_cancelled').notNullable().defaultTo(false);
    t.datetime('cancelled_at').nullable();
    t.bigInteger('created_by').unsigned().nullable();
    // The organiser's role when scheduling (a super admin in platform view schedules as org_admin).
    t.string('organiser_role', 32).notNullable();
    timestamps(knex, t);

    t.index(['organisation_id', 'starts_at'], 'idx_meetings_org_starts');
    t.index(['created_by'], 'idx_meetings_created_by');
    t.foreign('organisation_id', 'fk_meetings_organisation')
      .references('id')
      .inTable('organisations')
      .onDelete('CASCADE');
    t.foreign('created_by', 'fk_meetings_created_by').references('id').inTable('users').onDelete('SET NULL');
  });

  await knex.schema.createTable('meeting_audience', (t) => {
    tableDefaults(t);
    t.bigIncrements('id');
    t.bigInteger('organisation_id').unsigned().notNullable();
    t.bigInteger('meeting_id').unsigned().notNullable();
    t.enu('audience_type', ['role', 'hostel', 'floor', 'year', 'user']).notNullable();
    t.string('role', 32).nullable();
    t.enu('gender', ['male', 'female']).nullable();
    t.bigInteger('hostel_id').unsigned().nullable();
    t.smallint('floor').nullable();
    t.tinyint('year').nullable();
    t.bigInteger('user_id').unsigned().nullable();

    t.index(['meeting_id'], 'idx_meeting_audience_meeting');
    t.index(['organisation_id', 'audience_type'], 'idx_meeting_audience_org_type');
    t.index(['user_id'], 'idx_meeting_audience_user');
    t.index(['hostel_id'], 'idx_meeting_audience_hostel');
    t.foreign('meeting_id', 'fk_meeting_audience_meeting').references('id').inTable('meetings').onDelete('CASCADE');
    t.foreign('organisation_id', 'fk_meeting_audience_organisation')
      .references('id')
      .inTable('organisations')
      .onDelete('CASCADE');
    t.foreign('hostel_id', 'fk_meeting_audience_hostel').references('id').inTable('hostels').onDelete('CASCADE');
    t.foreign('user_id', 'fk_meeting_audience_user').references('id').inTable('users').onDelete('CASCADE');
  });
};

exports.down = async (knex) => {
  await knex.schema.dropTableIfExists('meeting_audience');
  await knex.schema.dropTableIfExists('meetings');
};
