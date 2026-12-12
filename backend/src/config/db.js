const fs = require('fs');
const mysql = require('mysql2/promise');
const env = require('./env');

/** TLS to MySQL: off by default (same host / private Docker network); "required" verifies the server. */
function sslOptions() {
  if (env.DB_SSL !== 'required') return undefined;
  const ssl = { rejectUnauthorized: true, minVersion: 'TLSv1.2' };
  if (env.DB_SSL_CA) ssl.ca = fs.readFileSync(env.DB_SSL_CA, 'utf8');
  return ssl;
}

/**
 * Connection pool sized for the API process. Requests wait for a free connection (up to
 * DB_QUEUE_LIMIT waiting requests); beyond that the API answers 503 instead of piling up memory.
 * Idle connections are closed after DB_IDLE_TIMEOUT_MS and TCP keep-alive detects dead peers.
 */
const pool = mysql.createPool({
  host: env.DB_HOST,
  port: env.DB_PORT,
  user: env.DB_USER,
  password: env.DB_PASSWORD,
  database: env.DB_NAME,
  waitForConnections: true,
  connectionLimit: env.DB_POOL_MAX,
  maxIdle: Math.max(1, Math.ceil(env.DB_POOL_MAX / 2)),
  idleTimeout: env.DB_IDLE_TIMEOUT_MS,
  queueLimit: env.DB_QUEUE_LIMIT,
  connectTimeout: env.DB_CONNECT_TIMEOUT_MS,
  enableKeepAlive: true,
  keepAliveInitialDelay: 10000,
  charset: 'utf8mb4_unicode_ci',
  timezone: 'Z',
  dateStrings: ['DATE'],
  decimalNumbers: true,
  namedPlaceholders: false,
  multipleStatements: false,
  ssl: sslOptions(),
});

// Every new session: UTC (TIMESTAMP columns round-trip consistently), a ceiling on how long one
// SELECT may run, and a shorter lock wait so a stuck transaction fails fast instead of hanging a request.
const SESSION_SETUP = `SET time_zone = '+00:00', SESSION max_execution_time = ${Number(env.DB_QUERY_TIMEOUT_MS)},
  SESSION innodb_lock_wait_timeout = ${Math.max(5, Math.ceil(env.DB_QUERY_TIMEOUT_MS / 1000))}`;

pool.pool.on('connection', (connection) => {
  connection.query(SESSION_SETUP, (err) => {
    if (err) console.error('[db] could not configure the session:', err.code || err.message);
  });
});

const UNAVAILABLE_CODES = new Set([
  'ECONNREFUSED',
  'ENOTFOUND',
  'ETIMEDOUT',
  'EHOSTUNREACH',
  'ECONNRESET',
  'EPIPE',
  'PROTOCOL_CONNECTION_LOST',
  'PROTOCOL_SEQUENCE_TIMEOUT',
  'ER_CON_COUNT_ERROR',
  'ER_TOO_MANY_USER_CONNECTIONS',
  'ER_SERVER_SHUTDOWN',
  'ER_QUERY_TIMEOUT',
  'ER_LOCK_WAIT_TIMEOUT',
  'ER_LOCK_DEADLOCK',
]);

/** True when the database is down, overloaded or timed out (a retry later may succeed). */
function isDbUnavailableError(err) {
  if (!err) return false;
  if (UNAVAILABLE_CODES.has(err.code)) return true;
  return err.message === 'Queue limit reached.' || err.message === 'Pool is closed.';
}

function describeDbError(err) {
  const target = `${env.DB_HOST}:${env.DB_PORT}`;
  switch (err.code) {
    case 'ECONNREFUSED':
    case 'ENOTFOUND':
    case 'ETIMEDOUT':
    case 'EHOSTUNREACH':
      return `Cannot reach MySQL at ${target} (${err.code}). Is the MySQL 8 server running?`;
    case 'ER_ACCESS_DENIED_ERROR':
      return `MySQL rejected the credentials for user "${env.DB_USER}". Check DB_USER / DB_PASSWORD in backend/.env.`;
    case 'ER_BAD_DB_ERROR':
      return `Database "${env.DB_NAME}" does not exist. Run "npm run setup" (or "npm run db:setup --prefix backend").`;
    case 'ER_NO_SUCH_TABLE':
      return `Database "${env.DB_NAME}" has no tables yet. Run "npm run setup" to apply migrations and seeds.`;
    default:
      return `MySQL error (${err.code || 'unknown'}): ${err.message}`;
  }
}

/**
 * Verifies connectivity and that migrations have been applied.
 * Throws an Error with a human readable message on failure.
 */
async function healthCheck() {
  try {
    await pool.query('SELECT 1');
    await pool.query('SELECT 1 FROM user_sessions LIMIT 1');
  } catch (err) {
    const wrapped = new Error(
      err.code === 'ER_NO_SUCH_TABLE'
        ? `Database "${env.DB_NAME}" is missing tables. Run "npm run migrate --prefix backend" to apply the latest migrations.`
        : describeDbError(err),
    );
    wrapped.code = err.code;
    throw wrapped;
  }
}

/** Callbacks waiting for the COMMIT of an open `withTransaction` connection. */
const commitCallbacks = new WeakMap();

function runSafely(fn) {
  try {
    fn();
  } catch (err) {
    console.error('[db] after-commit callback failed:', err.message);
  }
}

/**
 * Runs `fn` once the transaction on `conn` has committed (never after a rollback), or at once when there is
 * no transaction (no `conn`, or the pool itself). A failing callback never affects the request.
 */
function afterCommit(conn, fn) {
  if (!conn || conn === pool) {
    runSafely(fn);
    return;
  }
  const callbacks = commitCallbacks.get(conn);
  if (callbacks) callbacks.push(fn);
  else console.error('[db] afterCommit needs a connection opened by withTransaction; callback skipped');
}

/**
 * Runs `fn` inside a transaction on a dedicated connection.
 * The connection is always released; a failed rollback never hides the original error.
 */
async function withTransaction(fn) {
  const conn = await pool.getConnection();
  const callbacks = [];
  commitCallbacks.set(conn, callbacks);
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    callbacks.forEach(runSafely);
    return result;
  } catch (err) {
    try {
      await conn.rollback();
    } catch (rollbackErr) {
      console.error('[db] rollback failed:', rollbackErr.code || rollbackErr.message);
    }
    throw err;
  } finally {
    commitCallbacks.delete(conn);
    conn.release();
  }
}

module.exports = { pool, healthCheck, withTransaction, afterCommit, describeDbError, isDbUnavailableError };
