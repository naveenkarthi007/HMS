const { tableDefaults, timestamps } = require('../helpers');

/**
 * Discipline: an issue about a student, its photos, and its history (reported, action taken, closed, reopened).
 * The names and roles of the staff are copied, so the history stays readable after an account is deleted.
 */
exports.up = async (knex) => {
  await knex.schema.createTable('disciplinary_issues', (t) => {
    tableDefaults(t);
    t.bigIncrements('id');
    t.bigInteger('organisation_id').unsigned().notNullable();
    t.bigInteger('student_id').unsigned().notNullable();
    // Where the student lived when it was reported.
    t.bigInteger('hostel_id').unsigned().notNullable();
    t.smallint('floor').nullable();
    t.string('room_number', 20).nullable();
    t.enu('category', [
      'late_return',
      'fighting',
      'property_damage',
      'ragging',
      'smoking_alcohol',
      'misbehaviour',
      'other',
    ]).notNullable();
    t.enu('severity', ['low', 'medium', 'high']).notNullable();
    t.date('incident_date').notNullable();
    t.text('description').notNullable();
    t.enu('status', ['open', 'action_taken', 'closed']).notNullable().defaultTo('open');
    t.bigInteger('reported_by').unsigned().nullable();
    t.string('reported_by_name', 150).notNullable();
    t.string('reported_by_role', 40).notNullable();
    t.timestamp('closed_at').nullable();
    timestamps(knex, t);

    t.index(['organisation_id', 'status'], 'idx_discipline_org_status');
    t.index(['student_id'], 'idx_discipline_student');
    t.index(['hostel_id', 'status'], 'idx_discipline_hostel_status');
    t.foreign('organisation_id', 'fk_discipline_org').references('id').inTable('organisations').onDelete('CASCADE');
    t.foreign('student_id', 'fk_discipline_student').references('id').inTable('students').onDelete('CASCADE');
    t.foreign('hostel_id', 'fk_discipline_hostel').references('id').inTable('hostels').onDelete('RESTRICT');
    t.foreign('reported_by', 'fk_discipline_reported_by').references('id').inTable('users').onDelete('SET NULL');
  });

  await knex.schema.createTable('disciplinary_events', (t) => {
    tableDefaults(t);
    t.bigIncrements('id');
    t.bigInteger('organisation_id').unsigned().notNullable();
    t.bigInteger('issue_id').unsigned().notNullable();
    t.enu('event', ['reported', 'action', 'closed', 'reopened']).notNullable();
    t.enu('action_type', ['warning', 'parent_call', 'counselling', 'fine', 'suspension', 'other']).nullable();
    t.text('note').nullable();
    t.bigInteger('actor_id').unsigned().nullable();
    t.string('actor_name', 150).notNullable();
    t.string('actor_role', 40).notNullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());

    t.index(['issue_id'], 'idx_discipline_events_issue');
    t.foreign('organisation_id', 'fk_discipline_events_org')
      .references('id')
      .inTable('organisations')
      .onDelete('CASCADE');
    t.foreign('issue_id', 'fk_discipline_events_issue')
      .references('id')
      .inTable('disciplinary_issues')
      .onDelete('CASCADE');
    t.foreign('actor_id', 'fk_discipline_events_actor').references('id').inTable('users').onDelete('SET NULL');
  });

  await knex.schema.createTable('disciplinary_attachments', (t) => {
    tableDefaults(t);
    t.bigIncrements('id');
    t.bigInteger('organisation_id').unsigned().notNullable();
    t.bigInteger('issue_id').unsigned().notNullable();
    t.string('file_name', 255).notNullable();
    t.string('mime_type', 64).notNullable();
    t.integer('file_size').unsigned().notNullable();
    t.specificType('data', 'LONGBLOB').notNullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());

    t.index(['issue_id'], 'idx_discipline_attachments_issue');
    t.foreign('organisation_id', 'fk_discipline_attachments_org')
      .references('id')
      .inTable('organisations')
      .onDelete('CASCADE');
    t.foreign('issue_id', 'fk_discipline_attachments_issue')
      .references('id')
      .inTable('disciplinary_issues')
      .onDelete('CASCADE');
  });
};

exports.down = async (knex) => {
  await knex.schema.dropTableIfExists('disciplinary_attachments');
  await knex.schema.dropTableIfExists('disciplinary_events');
  await knex.schema.dropTableIfExists('disciplinary_issues');
};
