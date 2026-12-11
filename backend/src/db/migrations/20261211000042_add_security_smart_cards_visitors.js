const { tableDefaults } = require('../helpers');

/**
 * Security role, girls' smart cards and visitor requests.
 *
 * - users.role gains `security`: gate staff of an organisation, not tied to a hostel side.
 * - smart_card_requests: one submission (first issue, or a replacement) that the warden and then the girls'
 *   hostel manager approve. A student has at most one open submission.
 * - smart_card_people: the people in a submission (the student, father, mother, guardian) with their photos.
 *   The card shows, for each of them, the row of the latest approved submission. Rows are never replaced.
 * - visitor_requests: a visit from request to check-out; this table is the visitor log.
 */
const ROLES_BEFORE =
  "'super_admin', 'org_admin', 'boys_hostel_manager', 'girls_hostel_manager', 'warden', 'mess_manager', 'caretaker', 'student'";
const OPEN = "status IN ('pending_warden', 'pending_manager')";

exports.up = async (knex) => {
  await knex.raw(`ALTER TABLE users MODIFY COLUMN role ENUM(${ROLES_BEFORE}, 'security') NOT NULL`);

  await knex.schema.createTable('smart_card_requests', (t) => {
    tableDefaults(t);
    t.bigIncrements('id');
    t.bigInteger('organisation_id').unsigned().notNullable();
    t.bigInteger('student_id').unsigned().notNullable();
    t.enu('type', ['issue', 'replace']).notNullable();
    t.string('reason', 500).nullable();
    t.enu('status', ['pending_warden', 'pending_manager', 'approved', 'rejected'])
      .notNullable()
      .defaultTo('pending_warden');
    t.bigInteger('warden_id').unsigned().nullable();
    t.datetime('warden_at').nullable();
    t.string('warden_note', 500).nullable();
    t.bigInteger('manager_id').unsigned().nullable();
    t.datetime('manager_at').nullable();
    t.string('manager_note', 500).nullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());

    t.index(['student_id', 'status'], 'idx_scr_student');
    t.index(['organisation_id', 'status'], 'idx_scr_org');
    t.foreign('organisation_id', 'fk_scr_org').references('id').inTable('organisations').onDelete('CASCADE');
    t.foreign('student_id', 'fk_scr_student').references('id').inTable('students').onDelete('CASCADE');
    t.foreign('warden_id', 'fk_scr_warden').references('id').inTable('users').onDelete('SET NULL');
    t.foreign('manager_id', 'fk_scr_manager').references('id').inTable('users').onDelete('SET NULL');
  });
  // One open submission per student, even when two arrive at once. VIRTUAL: MySQL refuses a STORED column
  // built on a column with a cascading foreign key.
  await knex.raw(`
    ALTER TABLE smart_card_requests
      ADD COLUMN open_student_id BIGINT UNSIGNED GENERATED ALWAYS AS (IF(${OPEN}, student_id, NULL)) VIRTUAL,
      ADD UNIQUE KEY uq_scr_open_student (open_student_id)`);

  await knex.schema.createTable('smart_card_people', (t) => {
    tableDefaults(t);
    t.bigIncrements('id');
    t.bigInteger('organisation_id').unsigned().notNullable();
    t.bigInteger('request_id').unsigned().notNullable();
    t.bigInteger('student_id').unsigned().notNullable();
    t.enu('slot', ['student', 'father', 'mother', 'guardian']).notNullable();
    t.string('full_name', 120).notNullable();
    t.string('phone', 255).notNullable(); // encrypted
    t.string('mime_type', 64).notNullable();
    t.integer('file_size').unsigned().notNullable();
    t.specificType('photo', 'MEDIUMBLOB').notNullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());

    t.unique(['request_id', 'slot'], { indexName: 'uq_scp_request_slot' });
    t.index(['student_id', 'slot'], 'idx_scp_student');
    t.foreign('organisation_id', 'fk_scp_org').references('id').inTable('organisations').onDelete('CASCADE');
    t.foreign('request_id', 'fk_scp_request').references('id').inTable('smart_card_requests').onDelete('CASCADE');
    t.foreign('student_id', 'fk_scp_student').references('id').inTable('students').onDelete('CASCADE');
  });

  await knex.schema.createTable('visitor_requests', (t) => {
    tableDefaults(t);
    t.bigIncrements('id');
    t.bigInteger('organisation_id').unsigned().notNullable();
    t.bigInteger('student_id').unsigned().notNullable();
    t.bigInteger('hostel_id').unsigned().notNullable();
    // Girls only: the smart card entry the visitor is.
    t.bigInteger('person_id').unsigned().nullable();
    t.string('visitor_name', 120).notNullable();
    t.string('visitor_phone', 255).notNullable(); // encrypted
    t.enu('relation', ['father', 'mother', 'guardian', 'sibling', 'relative', 'friend', 'other']).notNullable();
    t.string('purpose', 500).notNullable();
    t.datetime('expected_arrival').notNullable();
    t.datetime('expected_departure').notNullable();
    t.enu('status', ['pending', 'approved', 'rejected', 'cancelled', 'inside', 'completed'])
      .notNullable()
      .defaultTo('pending');
    t.enu('created_via', ['student', 'security']).notNullable();
    t.bigInteger('created_by').unsigned().nullable();
    t.bigInteger('reviewed_by').unsigned().nullable();
    t.datetime('reviewed_at').nullable();
    t.string('review_note', 500).nullable();
    // How Security checked the visitor: boys by ID (type + last 4 only), girls by the smart card photo.
    t.string('id_type', 30).nullable();
    t.string('id_last4', 4).nullable();
    t.boolean('face_verified').notNullable().defaultTo(false);
    t.datetime('checked_in_at').nullable();
    t.bigInteger('checked_in_by').unsigned().nullable();
    t.datetime('checked_out_at').nullable();
    t.bigInteger('checked_out_by').unsigned().nullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());

    t.index(['organisation_id', 'status'], 'idx_visit_org_status');
    t.index(['organisation_id', 'expected_arrival'], 'idx_visit_org_arrival');
    t.index(['student_id', 'status'], 'idx_visit_student');
    t.foreign('organisation_id', 'fk_visit_org').references('id').inTable('organisations').onDelete('CASCADE');
    t.foreign('student_id', 'fk_visit_student').references('id').inTable('students').onDelete('CASCADE');
    t.foreign('hostel_id', 'fk_visit_hostel').references('id').inTable('hostels').onDelete('CASCADE');
    t.foreign('person_id', 'fk_visit_person').references('id').inTable('smart_card_people').onDelete('SET NULL');
    t.foreign('created_by', 'fk_visit_created_by').references('id').inTable('users').onDelete('SET NULL');
    t.foreign('reviewed_by', 'fk_visit_reviewed_by').references('id').inTable('users').onDelete('SET NULL');
    t.foreign('checked_in_by', 'fk_visit_in_by').references('id').inTable('users').onDelete('SET NULL');
    t.foreign('checked_out_by', 'fk_visit_out_by').references('id').inTable('users').onDelete('SET NULL');
  });
};

exports.down = async (knex) => {
  await knex.schema.dropTableIfExists('visitor_requests');
  await knex.schema.dropTableIfExists('smart_card_people');
  await knex.schema.dropTableIfExists('smart_card_requests');
  // Security accounts cannot exist without their role; sessions cascade, audit rows keep a NULL user.
  await knex('users').where('role', 'security').del();
  await knex.raw(`ALTER TABLE users MODIFY COLUMN role ENUM(${ROLES_BEFORE}) NOT NULL`);
};
