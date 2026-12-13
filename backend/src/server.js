require('./config/threads'); // first: sets the number of worker threads
const env = require('./config/env');
const { pool, healthCheck } = require('./config/db');
const app = require('./app');
const { cleanupExpired } = require('./modules/auth/sessions');
const { attachLiveServer } = require('./live/server');

const CLEANUP_EVERY_MS = 60 * 60 * 1000;
/** New connections that may wait to be accepted when very many people arrive at the same moment. */
const LISTEN_BACKLOG = 4096;

function startHousekeeping() {
  const run = () =>
    cleanupExpired()
      .then(({ refreshTokens, sessions }) => {
        if (refreshTokens || sessions) {
          console.log(`[housekeeping] removed ${refreshTokens} expired refresh tokens, ${sessions} ended sessions`);
        }
      })
      .catch((err) => console.error('[housekeeping] cleanup failed:', err.code || err.message));
  run();
  return setInterval(run, CLEANUP_EVERY_MS).unref();
}

async function start() {
  try {
    await healthCheck();
  } catch (err) {
    console.error(`\n[startup] ${err.message}\n`);
    await pool.end().catch(() => {});
    process.exit(1);
  }

  const server = app.listen({ port: env.PORT, backlog: LISTEN_BACKLOG }, () => {
    console.log(`[api] Hostel Management API listening on port ${env.PORT} (${env.NODE_ENV})`);
  });

  // Slow-client protection; keep-alive longer than the reverse proxy's so it never reuses a closed socket.
  server.requestTimeout = 120 * 1000;
  server.headersTimeout = 30 * 1000;
  server.keepAliveTimeout = 65 * 1000;

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(
        `\n[startup] Port ${env.PORT} is already in use. Stop the other process or change PORT in backend/.env.\n`,
      );
    } else {
      console.error('[startup] Server error:', err.message);
    }
    process.exit(1);
  });

  const live = attachLiveServer(server, app);
  const housekeeping = startHousekeeping();

  let stopping = false;
  const shutdown = (signal) => {
    if (stopping) return;
    stopping = true;
    console.log(`[api] ${signal} received, shutting down...`);
    clearInterval(housekeeping);
    live.close();
    server.close(() => {
      pool.end().finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(0), 10000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

process.on('unhandledRejection', (reason) => {
  console.error('[api] Unhandled promise rejection:', reason instanceof Error ? reason.message : reason);
});

start();
