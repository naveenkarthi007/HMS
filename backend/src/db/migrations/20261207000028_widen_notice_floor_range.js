/**
 * Floor-wise notices may target any floor a room can be on (-2 … 100), not only 0 … 5.
 * Year-wise values (1 … 5) are checked by the API. Existing rows already fit the wider range.
 */
exports.up = async (knex) => {
  await knex.raw('ALTER TABLE notice_target_values DROP CHECK chk_notice_target_values_range');
  await knex.raw(
    'ALTER TABLE notice_target_values ADD CONSTRAINT chk_notice_target_values_range CHECK (value BETWEEN -2 AND 100)',
  );
};

exports.down = async (knex) => {
  // Narrowing again only works when no notice targets a floor outside 0 … 5.
  await knex.raw('ALTER TABLE notice_target_values DROP CHECK chk_notice_target_values_range');
  await knex.raw(
    'ALTER TABLE notice_target_values ADD CONSTRAINT chk_notice_target_values_range CHECK (value BETWEEN 0 AND 5)',
  );
};
