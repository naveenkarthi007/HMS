/**
 * Worker threads for password checks. Load this file first: Node reads the thread count only once.
 *
 * bcrypt is slow on purpose and uses one CPU core per check. Node's default of 4 threads would make a rush of
 * sign-ins wait far longer than the server needs, so there is one per core, with a core left for the API itself.
 * Two more threads stay free for everything else that needs them (for example looking up the database host name).
 */
const os = require('os');

const PASSWORD_CHECKS = Math.max(1, os.availableParallelism() - 1);
const THREADS = Math.max(4, PASSWORD_CHECKS + 2);

if (!process.env.UV_THREADPOOL_SIZE) process.env.UV_THREADPOOL_SIZE = String(THREADS);

/** How many password checks may run at the same time. */
const passwordChecks = Math.max(1, Math.min(PASSWORD_CHECKS, Number(process.env.UV_THREADPOOL_SIZE) - 1 || 1));

module.exports = { passwordChecks };
