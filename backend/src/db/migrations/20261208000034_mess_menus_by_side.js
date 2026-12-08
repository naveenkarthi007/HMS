/**
 * Mess menus are shared across all boys' hostels or all girls' hostels of an organisation
 * rather than set per individual hostel.
 */
exports.up = async (knex) => {
  await knex.schema.alterTable('mess_menus', (t) => {
    t.enu('gender', ['male', 'female']).nullable().after('organisation_id');
  });

  await knex.raw(`
    UPDATE mess_menus m
    JOIN hostels h ON h.id = m.hostel_id
    SET m.gender = h.gender
  `);

  // Keep the most recently inserted menu if multiple hostels on the same side had a menu for the same date.
  await knex.raw(`
    DELETE m1 FROM mess_menus m1
    JOIN mess_menus m2
      ON m1.organisation_id = m2.organisation_id
     AND m1.gender = m2.gender
     AND m1.date = m2.date
     AND m1.id < m2.id
  `);

  await knex.raw(`ALTER TABLE mess_menus MODIFY COLUMN gender ENUM('male', 'female') NOT NULL`);

  await knex.schema.alterTable('mess_menus', (t) => {
    t.dropForeign('hostel_id', 'fk_mess_menus_hostel');
    t.dropUnique(['hostel_id', 'date'], 'uq_mess_menus_hostel_date');
    t.dropColumn('hostel_id');
    t.unique(['organisation_id', 'gender', 'date'], 'uq_mess_menus_org_gender_date');
  });
};

exports.down = async (knex) => {
  await knex.schema.alterTable('mess_menus', (t) => {
    t.dropUnique(['organisation_id', 'gender', 'date'], 'uq_mess_menus_org_gender_date');
    t.bigInteger('hostel_id').unsigned().nullable().after('organisation_id');
  });

  await knex.raw(`
    UPDATE mess_menus m
    JOIN (
      SELECT organisation_id, gender, MIN(id) AS hostel_id
      FROM hostels
      GROUP BY organisation_id, gender
    ) h ON h.organisation_id = m.organisation_id AND h.gender = m.gender
    SET m.hostel_id = h.hostel_id
  `);

  await knex.schema.alterTable('mess_menus', (t) => {
    t.dropColumn('gender');
    t.unique(['hostel_id', 'date'], 'uq_mess_menus_hostel_date');
    t.foreign('hostel_id', 'fk_mess_menus_hostel').references('id').inTable('hostels').onDelete('CASCADE');
  });
};
