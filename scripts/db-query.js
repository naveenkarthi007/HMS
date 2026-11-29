/**
 * Database Query Helper Script
 * Usage: node scripts/db-query.js "SELECT * FROM users LIMIT 5;"
 */
const { execSync } = require('child_process');

const query = process.argv[2] || 'SELECT id, name, email, role, is_active FROM users LIMIT 10;';

console.log(`\nExecuting SQL: ${query}\n`);

try {
  const result = execSync(
    `docker compose exec backend node -e "const { pool } = require('./src/config/db'); pool.query(process.argv[1]).then(([r]) => console.table(r)).catch(err => console.error(err.message)).finally(() => pool.end());" "${query}"`,
    { stdio: 'inherit' }
  );
} catch (err) {
  // execSync handles output
}
