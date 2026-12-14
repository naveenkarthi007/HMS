const crypto = require('crypto');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');

const env = require('./config/env');
const { pool } = require('./config/db');
const { errorHandler, notFoundHandler } = require('./middleware/errorHandler');
const { csrfProtection } = require('./middleware/csrf');
const authenticate = require('./middleware/authenticate');
const { identifyRequester, apiLimiter, bulkLimits } = require('./middleware/rateLimits');
const asyncHandler = require('./utils/asyncHandler');
const { securityLog } = require('./utils/securityLog');
const { decodeCookieToken } = require('./utils/cookieCodec');

const authRoutes = require('./modules/auth/routes');
const organisationRoutes = require('./modules/organisations/routes');
const hostelRoutes = require('./modules/hostels/routes');
const roomRoutes = require('./modules/rooms/routes');
const wardenRoutes = require('./modules/wardens/routes');
const hostelManagerRoutes = require('./modules/hostel-managers/routes');
const { messManagerRoutes, caretakerRoutes, securityStaffRoutes } = require('./modules/support-staff/routes');
const studentRoutes = require('./modules/students/routes');
const allocationRoutes = require('./modules/allocations/routes');
const complaintRoutes = require('./modules/complaints/routes');
const disciplineRoutes = require('./modules/discipline/routes');
const leaveRoutes = require('./modules/leaves/routes');
const noticeRoutes = require('./modules/notices/routes');
const meetingRoutes = require('./modules/meetings/routes');
const reportRoutes = require('./modules/reports/routes');
const attendanceRoutes = require('./modules/attendance/routes');
const dashboardRoutes = require('./modules/dashboard/routes');
const messRoutes = require('./modules/mess/routes');
const applicationRoutes = require('./modules/applications/routes');
const outingRoutes = require('./modules/outings/routes');
const auditRoutes = require('./modules/audit/routes');
const brandingRoutes = require('./modules/branding/routes');
const smartCardRoutes = require('./modules/smart-cards/routes');
const visitorRoutes = require('./modules/visitors/routes');

/** The API is served at /api/v1 and, behind the production reverse proxy, at /hostel/api/v1. */
const API_PREFIXES = ['/api/v1', '/hostel/api/v1'];

const app = express();

app.disable('x-powered-by');
app.set('etag', false);
app.set('trust proxy', env.trustProxy);

// Correlation id for logs and 5xx responses.
app.use((req, res, next) => {
  req.id = crypto.randomUUID();
  res.setHeader('X-Request-Id', req.id);
  next();
});

// The API only ever returns JSON or CSV downloads: forbid everything a browser could render or frame.
app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'none'"],
      },
    },
    crossOriginResourcePolicy: { policy: 'same-origin' },
    crossOriginOpenerPolicy: { policy: 'same-origin' },
    frameguard: { action: 'deny' },
    referrerPolicy: { policy: 'no-referrer' },
    strictTransportSecurity: env.isProd ? { maxAge: 31536000, includeSubDomains: true } : false,
  }),
);

// Responses contain personal data: never let a browser or proxy store them.
app.use((req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  next();
});

// Credentialed CORS only for exact, configured origins (the SPA itself is same-origin and needs none).
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || env.corsOrigins.includes(origin)) return callback(null, origin || false);
      return callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'X-Requested-With', 'X-Organisation-Id'],
    exposedHeaders: ['Content-Disposition', 'X-Row-Count', 'X-Request-Id', 'Retry-After'],
    maxAge: 600,
  }),
);
app.use((req, res, next) => {
  const origin = req.get('origin');
  if (origin && req.method === 'OPTIONS' && !env.corsOrigins.includes(origin)) {
    securityLog('cors_blocked', req, { origin });
  }
  next();
});

app.use(cookieParser());
app.use((req, res, next) => {
  if (req.cookies) {
    if (req.cookies.access_token) {
      req.cookies.access_token = decodeCookieToken(req.cookies.access_token);
    }
    if (req.cookies.refresh_token) {
      req.cookies.refresh_token = decodeCookieToken(req.cookies.refresh_token);
    }
  }
  next();
});

if (!env.isTest) {
  morgan.token('id', (req) => req.id);
  morgan.token('user', (req) => (req.user ? String(req.user.id) : '-'));
  app.use(
    morgan(env.isDev ? 'dev' : ':remote-addr :id :user ":method :url" :status :res[content-length] :response-time ms', {
      skip: (req) => env.isProd && req.path.endsWith('/health'),
    }),
  );
}

const api = express.Router();

api.use(identifyRequester);
api.use(apiLimiter);
api.use(csrfProtection);
api.use(bulkLimits);

// JSON bodies only, parsed after the rate limits. CSV imports and logo uploads may be larger, but only
// for someone who is signed in: anonymous callers are held to the small limit everywhere.
const smallJson = express.json({ limit: '256kb' });
const largeJson = express.json({ limit: '2mb' });
const logoJson = express.json({ limit: '15mb' });
api.use(
  asyncHandler(async (req, res, next) => {
    const large = (/\/logo\/?$/.test(req.path) && logoJson) || (/\/import\/?$/.test(req.path) && largeJson);
    const parser = large && (await authenticate.resolveUser(req)).user ? large : smallJson;
    parser(req, res, next);
  }),
);

api.get(
  '/health',
  asyncHandler(async (req, res) => {
    await pool.query('SELECT 1');
    res.json({ success: true, data: { status: 'ok' } });
  }),
);

api.use('/auth', authRoutes);
api.use('/organisations', organisationRoutes);
api.use('/hostels', hostelRoutes);
api.use('/rooms', roomRoutes);
api.use('/wardens', wardenRoutes);
api.use('/hostel-managers', hostelManagerRoutes);
api.use('/mess-managers', messManagerRoutes);
api.use('/caretakers', caretakerRoutes);
api.use('/students', studentRoutes);
api.use('/allocations', allocationRoutes);
api.use('/complaints', complaintRoutes);
api.use('/discipline', disciplineRoutes);
api.use('/leaves', leaveRoutes);
api.use('/notices', noticeRoutes);
api.use('/meetings', meetingRoutes);
api.use('/reports', reportRoutes);
api.use('/attendance', attendanceRoutes);
api.use('/dashboard', dashboardRoutes);
api.use('/mess', messRoutes);
api.use('/applications', applicationRoutes);
api.use('/outings', outingRoutes);
api.use('/audit-logs', auditRoutes);
api.use('/branding', brandingRoutes);
api.use('/security-staff', securityStaffRoutes);
api.use('/smart-cards', smartCardRoutes);
api.use('/visitors', visitorRoutes);

app.use(API_PREFIXES, api);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
