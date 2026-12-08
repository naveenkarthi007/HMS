const { tableDefaults, timestamps } = require('../helpers');

/**
 * What a caretaker looks after: a whole hostel, one floor, a range of rooms or one room (same rules as
 * warden_assignments). A caretaker may have several.
 */
exports.up = (knex) =>
  knex.schema.createTable('caretaker_assignments', (t) => {
    tableDefaults(t);
    t.bigIncrements('id');
    t.bigInteger('organisation_id').unsigned().notNullable();
    t.bigInteger('user_id').unsigned().notNullable();
    t.bigInteger('hostel_id').unsigned().notNullable();
    t.enu('scope_type', ['hostel', 'floor', 'room_range', 'room']).notNullable().defaultTo('hostel');
    t.smallint('floor').nullable();
    t.string('room_start', 20).nullable();
    t.string('room_end', 20).nullable();
    t.string('room_number', 20).nullable();
    timestamps(knex, t);

    t.index(['user_id', 'hostel_id'], 'idx_ca_user_hostel');
    t.index(['organisation_id'], 'idx_ca_org');
    t.foreign('organisation_id', 'fk_ca_org').references('id').inTable('organisations').onDelete('CASCADE');
    t.foreign('user_id', 'fk_ca_user').references('id').inTable('users').onDelete('CASCADE');
    t.foreign('hostel_id', 'fk_ca_hostel').references('id').inTable('hostels').onDelete('CASCADE');
  });

exports.down = (knex) => knex.schema.dropTableIfExists('caretaker_assignments');
