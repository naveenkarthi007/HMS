/**
 * Store the student's floor and room number on each complaint so floor-based caretaker
 * assignment and visibility remain accurate even if the student later changes rooms.
 */
exports.up = async (knex) => {
  await knex.schema.alterTable('complaints', (t) => {
    t.smallint('floor').nullable().after('hostel_id');
    t.string('room_number', 20).nullable().after('floor');
    t.index(['hostel_id', 'floor'], 'idx_complaints_hostel_floor');
  });

  await knex.raw(`
    UPDATE complaints c
    JOIN allocations a ON a.student_id = c.student_id AND a.status = 'active'
    JOIN rooms r ON r.id = a.room_id
    SET c.floor = r.floor,
        c.room_number = r.room_number
    WHERE c.floor IS NULL
  `);
};

exports.down = (knex) =>
  knex.schema.alterTable('complaints', (t) => {
    t.dropIndex(['hostel_id', 'floor'], 'idx_complaints_hostel_floor');
    t.dropColumn('room_number');
    t.dropColumn('floor');
  });
