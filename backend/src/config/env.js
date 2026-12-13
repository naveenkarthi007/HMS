const path = require('path');
const dotenv = require('dotenv');
const { z } = require('zod');

dotenv.config({ path: path.resolve(__dirname, '../../.env'), quiet: true });

/** Values that appear in the example files; a production server must never run with them. */
const PLACEHOLDER = /(replace_with|change_this|changeme|change-me|example|your_secret|secret123|password123)/i;

/** Optional on/off flag: "true/false", "1/0", "yes/no", "on/off". Missing or empty → undefined. */
const optionalBool = () =>
  z.preprocess((v) => {
    if (v === undefined || v === null || v === '') return undefined;
    if (typeof v === 'boolean') return v;
    const s = String(v).trim().toLowerCase();
    if (['1', 'true', 'yes', 'on'].includes(s)) return true;
    if (['0', 'false', 'no', 'off'].includes(s)) return false;
    return v;
  }, z.boolean({ error: 'Use true or false' }).optional());

const int = (fallback, min, max) => z.coerce.number().int().min(min).max(max).default(fallback);

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: int(5000, 1, 65535),

    // Browser origins allowed to call the API with credentials. Comma separated, exact match only.
    // CORS_ORIGIN (single value) is still read for older .env files.
    CORS_ORIGINS: z.string().optional(),
    CORS_ORIGIN: z.string().optional(),

    // Which reverse proxies Express trusts for the client IP (X-Forwarded-For).
    // Examples: "loopback", "loopback, uniquelocal", "1", "false".
    TRUST_PROXY: z.string().optional(),

    DB_HOST: z.string().min(1, 'DB_HOST is required'),
    DB_PORT: int(3306, 1, 65535),
    DB_USER: z.string().min(1, 'DB_USER is required'),
    DB_PASSWORD: z.string({ error: 'DB_PASSWORD is required (it may be empty: DB_PASSWORD=)' }),
    DB_NAME: z
      .string()
      .min(1, 'DB_NAME is required')
      .regex(/^[A-Za-z0-9_]+$/, 'DB_NAME may only contain letters, digits and underscores'),
    DB_POOL_MAX: int(25, 1, 200),
    DB_QUEUE_LIMIT: int(10000, 0, 100000),
    DB_CONNECT_TIMEOUT_MS: int(10000, 1000, 120000),
    DB_IDLE_TIMEOUT_MS: int(60000, 1000, 3600000),
    DB_QUERY_TIMEOUT_MS: int(15000, 1000, 600000),
    DB_SSL: z.enum(['off', 'required']).default('off'),
    DB_SSL_CA: z.string().optional(),

    JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
    JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
    ACCESS_TOKEN_TTL_MINUTES: int(15, 1, 60),
    REFRESH_TOKEN_TTL_DAYS: int(7, 1, 30),
    // Hard limit for one sign-in, however often it is refreshed.
    SESSION_MAX_DAYS: int(30, 1, 90),
    BCRYPT_ROUNDS: int(12, 10, 15),

    // Per 15 minutes and network address. A whole hostel often shares one public address, so these must allow for
    // everybody behind it. Guessing one person's password is limited separately (8 failures per account).
    RATE_LIMIT_IP_REQUESTS: int(20000, 100, 1000000),
    RATE_LIMIT_IP_FAILED_LOGINS: int(300, 10, 100000),

    // Time zone of the institutes (IANA name). "Today" for default dates is this zone's calendar date.
    APP_TIMEZONE: z
      .string()
      .default('Asia/Kolkata')
      .refine((tz) => {
        try {
          new Intl.DateTimeFormat('en-CA', { timeZone: tz });
          return true;
        } catch {
          return false;
        }
      }, 'APP_TIMEZONE must be an IANA time zone such as Asia/Kolkata'),

    // Cookies are only sent over HTTPS when true. Defaults to true in production.
    COOKIE_SECURE: optionalBool(),

    // 32 random bytes (base64 or 64 hex characters) used to encrypt contact details at rest.
    DATA_ENCRYPTION_KEY: z.string().min(1, 'DATA_ENCRYPTION_KEY is required (see backend/.env.example)'),
  })
  .refine((v) => v.JWT_ACCESS_SECRET !== v.JWT_REFRESH_SECRET, {
    message: 'JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be different',
    path: ['JWT_REFRESH_SECRET'],
  });

function fail(lines) {
  console.error(
    [
      '',
      '[config] Invalid or missing environment variables in backend/.env:',
      ...lines,
      '',
      'Copy backend/.env.example to backend/.env and fill in the values.',
      '',
    ].join('\n'),
  );
  process.exit(1);
}

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  fail(parsed.error.issues.map((issue) => `  - ${issue.path.join('.') || 'env'}: ${issue.message}`));
}

const data = parsed.data;
const isProd = data.NODE_ENV === 'production';

/** Decodes the data key (base64 or hex) and checks it is exactly 32 bytes. */
function decodeKey(value) {
  const text = value.trim();
  const buf = /^[0-9a-f]{64}$/i.test(text) ? Buffer.from(text, 'hex') : Buffer.from(text, 'base64');
  return buf.length === 32 ? buf : null;
}

const dataKey = decodeKey(data.DATA_ENCRYPTION_KEY);
const problems = [];
if (!dataKey) {
  problems.push(
    '  - DATA_ENCRYPTION_KEY: must be 32 random bytes as base64 or 64 hex characters. Generate one with:',
    '      node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'base64\'))"',
  );
}

const origins = [data.CORS_ORIGINS, data.CORS_ORIGIN]
  .filter(Boolean)
  .flatMap((v) => v.split(','))
  .map((v) => v.trim().replace(/\/+$/, ''))
  .filter(Boolean);
for (const origin of origins) {
  let ok = false;
  try {
    const url = new URL(origin);
    ok = ['http:', 'https:'].includes(url.protocol) && url.origin === origin;
  } catch {
    ok = false;
  }
  if (!ok) problems.push(`  - CORS_ORIGINS: "${origin}" is not an origin like https://example.com`);
}
if (!isProd && !origins.length) origins.push('http://localhost:5173');

const cookieSecure = data.COOKIE_SECURE ?? isProd;

if (isProd) {
  for (const key of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET', 'DATA_ENCRYPTION_KEY']) {
    if (PLACEHOLDER.test(data[key])) problems.push(`  - ${key}: still contains an example value; generate a real secret`);
  }
  if (!data.DB_PASSWORD || PLACEHOLDER.test(data.DB_PASSWORD)) {
    problems.push('  - DB_PASSWORD: set a strong database password for production');
  }
  if (origins.some((o) => o.startsWith('http://') && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o))) {
    problems.push('  - CORS_ORIGINS: production origins must use https://');
  }
}
if (problems.length) fail(problems);

/** Express "trust proxy" value: production sits behind Caddy (+ optional Cloudflare tunnel). */
function trustProxy(value) {
  if (value === undefined || value.trim() === '') return isProd ? 'loopback, uniquelocal' : 'loopback';
  const v = value.trim().toLowerCase();
  if (v === 'false' || v === '0') return false;
  if (v === 'true') return true;
  if (/^\d+$/.test(v)) return Number(v);
  return value;
}

const env = Object.freeze({
  ...data,
  isDev: data.NODE_ENV === 'development',
  isProd,
  isTest: data.NODE_ENV === 'test',
  corsOrigins: Object.freeze(origins),
  trustProxy: trustProxy(data.TRUST_PROXY),
  cookieSecure,
  dataKey,
});

module.exports = env;
