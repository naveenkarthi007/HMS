/**
 * Runs one SQL statement inside the backend container (docker compose) and prints the result.
 *
 * Usage:
 *   node scripts/db-query.js "SELECT id, name, email, role, is_active FROM users LIMIT 10"
 *   node scripts/db-query.js --write "UPDATE ..."      (anything other than SELECT/SHOW/DESCRIBE/EXPLAIN)
 *
 * The statement is passed as a separate argument (no shell is involved, so quotes and $(...) in the
 * SQL cannot run commands). Read-only statements are the default; changes need --write.
 * Note: contact fields (phone, guardian, address) are stored encrypted and print as "enc:v1:...".
 */
const { execFileSync } = require('child_process');

const args = process.argv.slice(2);
const allowWrite = args[0] === '--write';
const query = (allowWrite ? args[1] : args[0]) || 'SELECT id, name, email, role, is_active FROM users LIMIT 10';

const readOnly = /^\s*(SELECT|SHOW|DESCRIBE|DESC|EXPLAIN)\b/i.test(query);
if (!readOnly && !allowWrite) {
  console.error('Refusing to run a statement that changes data. Add --write if you really mean it.');
  process.exit(1);
}

const script = `
const { pool } = require('./src/config/db');
pool.query(process.argv[1])
  .then(([rows]) => (Array.isArray(rows) ? console.table(rows) : console.log(rows)))
  .catch((err) => { console.error(err.code || '', err.message); process.exitCode = 1; })
  .finally(() => pool.end());
`;

console.log(`\nExecuting SQL: ${query}\n`);
try {
  execFileSync('docker', ['compose', 'exec', '-T', 'backend', 'node', '-e', script, query], { stdio: 'inherit' });
} catch {
  process.exitCode = 1;
}
