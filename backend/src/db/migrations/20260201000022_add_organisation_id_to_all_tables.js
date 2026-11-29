const TABLES = [
  {
    name: 'hostel_wardens',
    after: 'id',
    nullable: false,
    onDelete: 'CASCADE',
    backfill: 'UPDATE hostel_wardens t JOIN hostels p ON p.id = t.hostel_id SET t.organisation_id = p.organisation_id',
  },
  {
    name: 'warden_assignments',
    after: 'id',
    nullable: false,
    onDelete: 'CASCADE',
    backfill: 'UPDATE warden_assignments t JOIN hostels p ON p.id = t.hostel_id SET t.organisation_id = p.organisation_id',
  },
  {
    name: 'rooms',
    after: 'id',
    nullable: false,
    onDelete: 'RESTRICT',
    backfill: 'UPDATE rooms t JOIN hostels p ON p.id = t.hostel_id SET t.organisation_id = p.organisation_id',
  },
  {
    name: 'allocations',
    after: 'id',
    nullable: false,
    onDelete: 'RESTRICT',
    backfill: 'UPDATE allocations t JOIN students p ON p.id = t.student_id SET t.organisation_id = p.organisation_id',
  },
  {
    name: 'complaints',
    after: 'id',
    nullable: false,
    onDelete: 'RESTRICT',
    backfill: 'UPDATE complaints t JOIN hostels p ON p.id = t.hostel_id SET t.organisation_id = p.organisation_id',
  },
  {
    name: 'leave_requests',
    after: 'id',
    nullable: false,
    onDelete: 'RESTRICT',
    backfill: 'UPDATE leave_requests t JOIN students p ON p.id = t.student_id SET t.organisation_id = p.organisation_id',
  },
  {
    name: 'attendance',
    after: 'id',
    nullable: false,
    onDelete: 'RESTRICT',
    backfill: 'UPDATE attendance t JOIN hostels p ON p.id = t.hostel_id SET t.organisation_id = p.organisation_id',
  },
  {
    name: 'refresh_tokens',
    after: 'id',
    nullable: true,
    onDelete: 'CASCADE',
    backfill: 'UPDATE refresh_tokens t JOIN users p ON p.id = t.user_id SET t.organisation_id = p.organisation_id',
  },
  {
    name: 'mess_menus',
    after: 'id',
    nullable: false,
    onDelete: 'RESTRICT',
    backfill: 'UPDATE mess_menus t JOIN hostels p ON p.id = t.hostel_id SET t.organisation_id = p.organisation_id',
  },
  {
    name: 'hostel_applications',
    after: 'id',
    nullable: false,
    onDelete: 'RESTRICT',
    backfill: 'UPDATE hostel_applications t JOIN students p ON p.id = t.student_id SET t.organisation_id = p.organisation_id',
  },
  {
    name: 'outing_requests',
    after: 'id',
    nullable: false,
    onDelete: 'RESTRICT',
    backfill: 'UPDATE outing_requests t JOIN hostels p ON p.id = t.hostel_id SET t.organisation_id = p.organisation_id',
  },
  {
    name: 'notice_target_values',
    after: 'id',
    nullable: false,
    onDelete: 'CASCADE',
    backfill: 'UPDATE notice_target_values t JOIN notices p ON p.id = t.notice_id SET t.organisation_id = p.organisation_id',
  },
];

exports.up = async (knex) => {
  for (const tbl of TABLES) {
    await knex.schema.alterTable(tbl.name, (t) => {
      t.bigInteger('organisation_id').unsigned().nullable().after(tbl.after);
      t.index(['organisation_id'], `idx_${tbl.name}_org`);
    });

    await knex.raw(tbl.backfill);

    if (!tbl.nullable) {
      await knex.raw(`ALTER TABLE ${tbl.name} MODIFY COLUMN organisation_id BIGINT UNSIGNED NOT NULL`);
    }

    await knex.schema.alterTable(tbl.name, (t) => {
      t.foreign('organisation_id', `fk_${tbl.name}_org`)
        .references('id')
        .inTable('organisations')
        .onDelete(tbl.onDelete);
    });
  }
};

exports.down = async (knex) => {
  for (const tbl of [...TABLES].reverse()) {
    await knex.schema.alterTable(tbl.name, (t) => {
      t.dropForeign('organisation_id', `fk_${tbl.name}_org`);
      t.dropIndex(['organisation_id'], `idx_${tbl.name}_org`);
      t.dropColumn('organisation_id');
    });
  }
};
