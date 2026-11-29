/**
 * Encrypts personal contact details at rest (AES-256-GCM, see src/utils/fieldCrypto.js):
 *   users.phone, students.guardian_name, students.guardian_phone, students.address
 * and adds users.phone_hash, a keyed HMAC used to search by full phone number.
 *
 * Columns are widened first because ciphertext is longer than the plain value.
 * The migration is idempotent (already-encrypted values are skipped) and reversible:
 * `down` decrypts every value with the same DATA_ENCRYPTION_KEY and restores the old column sizes.
 */
const { encrypt, decrypt, isEncrypted, phoneIndex } = require('../../utils/fieldCrypto');

const BATCH = 500;

async function eachBatch(knex, table, columns, fn) {
  let lastId = 0;
  for (;;) {
    const rows = await knex(table)
      .select(['id', ...columns])
      .where('id', '>', lastId)
      .orderBy('id')
      .limit(BATCH);
    if (!rows.length) return;
    for (const row of rows) await fn(row);
    lastId = rows[rows.length - 1].id;
  }
}

exports.up = async (knex) => {
  await knex.schema.alterTable('users', (t) => {
    t.string('phone', 255).nullable().alter();
    t.string('phone_hash', 64).nullable().after('phone');
    t.index(['phone_hash'], 'idx_users_phone_hash');
  });
  await knex.schema.alterTable('students', (t) => {
    t.string('guardian_name', 1024).nullable().alter();
    t.string('guardian_phone', 255).nullable().alter();
    t.string('address', 2048).nullable().alter();
  });

  await knex.transaction(async (trx) => {
    await eachBatch(trx, 'users', ['phone'], async (row) => {
      if (row.phone === null || row.phone === '') return;
      const plain = isEncrypted(row.phone) ? decrypt(row.phone) : row.phone;
      await trx('users')
        .where({ id: row.id })
        .update({ phone: encrypt(plain), phone_hash: phoneIndex(plain) });
    });
    await eachBatch(trx, 'students', ['guardian_name', 'guardian_phone', 'address'], async (row) => {
      const update = {};
      for (const column of ['guardian_name', 'guardian_phone', 'address']) {
        const value = row[column];
        if (value !== null && value !== '' && !isEncrypted(value)) update[column] = encrypt(value);
      }
      if (Object.keys(update).length) await trx('students').where({ id: row.id }).update(update);
    });
  });
};

exports.down = async (knex) => {
  await knex.transaction(async (trx) => {
    await eachBatch(trx, 'users', ['phone'], async (row) => {
      if (isEncrypted(row.phone)) await trx('users').where({ id: row.id }).update({ phone: decrypt(row.phone) });
    });
    await eachBatch(trx, 'students', ['guardian_name', 'guardian_phone', 'address'], async (row) => {
      const update = {};
      for (const column of ['guardian_name', 'guardian_phone', 'address']) {
        if (isEncrypted(row[column])) update[column] = decrypt(row[column]);
      }
      if (Object.keys(update).length) await trx('students').where({ id: row.id }).update(update);
    });
  });

  await knex.schema.alterTable('users', (t) => {
    t.dropIndex(['phone_hash'], 'idx_users_phone_hash');
    t.dropColumn('phone_hash');
    t.string('phone', 20).nullable().alter();
  });
  await knex.schema.alterTable('students', (t) => {
    t.string('guardian_name', 120).nullable().alter();
    t.string('guardian_phone', 20).nullable().alter();
    t.string('address', 255).nullable().alter();
  });
};
