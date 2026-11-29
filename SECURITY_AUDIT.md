# Security, data-integrity and reliability audit

**Project:** HostelHub (React + Vite · Express · MySQL 8) · **Date:** 29 Nov 2026 · **Scope:** whole repository (backend, frontend, database, Docker/Caddy/nginx deployment files, helper scripts) at commit `2e078d1` plus the working-tree changes described here.

Severity: **Critical** (exploitable now, high impact) · **High** · **Medium** · **Low** · **Info**.
Status: **Fixed** = changed and verified by a test · **Fixed (config)** = changed, could not be run here (Docker was not running) · **Action needed** = needs someone with access to the servers or accounts.

---

## Action needed before or right after the next deployment

1. **Revoke the Cloudflare tunnel token** that was committed in `docker-compose.yml` (it is in the pushed git history), create a new one and put it in the server's `.env` as `CLOUDFLARE_TUNNEL_TOKEN`.
2. **Add `DATA_ENCRYPTION_KEY`** (32 random bytes, base64) to the server's `.env` **and store a backup of it** in a password manager or secret store. The API refuses to start without it; migration 26 then encrypts the contact fields with it. If the key is lost, those fields cannot be recovered.
3. `DB_PASSWORD`, `DB_ROOT_PASSWORD`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` and `CLOUDFLARE_TUNNEL_TOKEN` are now **required** by `docker-compose.yml`; there are no built-in defaults. If the server ever ran on the old defaults (`root_change_this_secret` / `db_change_this_secret`) or the example JWT secrets, change them.
4. If the production database was ever loaded with demo data, the demo accounts (`super@hms.dev` and others, password `Password@123`) may still work there. `scripts/login-test.js` was pointed at the production site with exactly those credentials. **Change or deactivate them.**
5. **Tell students:** after deployment, every existing student must choose a new password at their next sign-in. Migration 25 flags them, because their passwords were all set by admins, often one shared CSV default.
6. **Everyone signs in again once:** migration 24 replaces the old refresh tokens with server-side sessions.

---

## 1. Bugs and errors identified

| # | Bug | Where | Status |
| --- | --- | --- | --- |
| B1 | **No data in local development.** The app is built with Vite `base: '/hostel/'` and calls `/hostel/api/v1/...`, but the dev proxy only forwarded `/api`. Every API call returned the SPA's `index.html` (HTTP 200, `text/html`), so screens stayed empty or failed. | `frontend/vite.config.js`, `src/api/client.js` | Fixed: `/hostel/api` now proxied, API base derived from `BASE_URL`. Verified with curl and the browser. |
| B2 | **Platform view showed the wrong organisation's data.** The client sent `X-Organisation-Id` only when `window.location.pathname.startsWith('/admin')`. Under `/hostel/admin/...` that is never true, so the header was never sent and the super admin's "organisation" pages ran with no organisation. Lists mixed every organisation (`hostelScope` returned `1=1`). Creates failed (`organisation_id` NULL, giving 500/400). Edits silently changed nothing (`WHERE organisation_id = NULL`) yet still reported success. | `src/api/client.js`, `middleware/authorize.js`, `hostels/service.js` | Fixed: router-relative path, and the API now requires an organisation on organisation routes. Verified (tests and browser). |
| B3 | **Editing a notice always failed (HTTP 500, nothing saved).** Commit `d02cf79` added an `organisationId` parameter to `saveTargetValues()` but only updated `create()`. `update()` passed the values array as the organisation id and `values` became `undefined`. | `notices/service.js` | Fixed. Verified with the regression suite and by editing a notice in the browser. |
| B4 | **The super admin bypassed every role check.** `authorize()` returned `next()` for any super admin on any route, including student-only routes (e.g. `POST /complaints`) and organisation routes with no organisation (see B2). | `middleware/authorize.js` | Fixed: super admin is allowed only on platform routes, and on organisation routes with a valid `X-Organisation-Id`. Verified. |
| B5 | **Login timing revealed which emails exist.** The decoy bcrypt hash used cost 4 while real hashes use cost 12, so unknown emails were answered far faster. | `auth/service.js` | Fixed (same cost). Measured afterwards: 203 ms (known email) vs 197 ms (unknown). |
| B6 | **Stale permissions for up to 15 minutes.** Role, organisation and gender were read from the access token. A deactivated user, a demoted manager or a signed-out (stolen) token kept working until the token expired. | `middleware/authenticate.js` | Fixed: the session and account are checked in the database on every request. Verified (logout, deactivation, reset). |
| B7 | Two browser tabs refreshing at the same moment looked like token theft and signed the user out everywhere. | `auth/service.js`, `api/client.js` | Fixed: 60-second rotation grace window, and the client re-checks the session before giving up. Verified. |
| B8 | `refresh_tokens` grew without limit. Expired rows were only deleted at that user's next login, and every refresh adds a row. | `auth/service.js` | Fixed: hourly clean-up job (`server.js`). |
| B9 | **One wrong flag could erase production.** The demo seed `TRUNCATE`s every table, and the Docker entrypoint runs it on every container start when `SEED_DB=true`. | `db/seeds/01_demo_data.js`, `docker-entrypoint.sh` | Fixed: the seed refuses to run in production unless `ALLOW_DEMO_SEED=true` **and** the database has no organisations. |
| B10 | The production login page listed every demo account together with the demo password. | `pages/auth/LoginPage.jsx` | Fixed: development builds only. Verified the password string is absent from the production bundle. |
| B11 | Unlimited queue for database connections (`queueLimit: 0`), no query time limit and no keep-alive. Under load, requests piled up in memory or hung. | `config/db.js` | Fixed (see section 7). Verified with an overload test. |
| B12 | A database outage produced a generic 500. Some unmapped MySQL errors became 500s. Error logs printed the full SQL **with values** (mysql2 `err.sql`), including password hashes and personal data. | `middleware/errorHandler.js` | Fixed: 503 with `Retry-After`, more mapped codes, redacted logs. |
| B13 | The 404 response echoed the requested URL (`Route GET /api/... not found`). | `middleware/errorHandler.js` | Fixed: "Endpoints venuma?". |
| B14 | **Rate limits keyed by the proxy's IP.** Behind Caddy and the Cloudflare tunnel with `trust proxy = 1`, the client IP can resolve to the proxy. Then all users share one bucket (2000 requests per 15 minutes for everyone), and 10 failed logins by anyone lock everyone out. | `app.js`, `Caddyfile` | Fixed: Caddy `trusted_proxies` + `client_ip_headers`, backend `TRUST_PROXY`, per-user limits for signed-in traffic. Fixed (config): the proxy chain was not run here. |
| B15 | **Students could sign in as each other.** CSV-imported students all get the same default password, and students cannot change it. | students import / auth | Fixed (approved): admin-set passwords must be replaced at first sign-in. Verified (API and browser). |
| B16 | The super admin's sidebar "Management" links opened organisation pages without an organisation (mixed data, see B2). | `routes/RoleRoute.jsx` | Fixed: they now redirect to Organisations with a "choose an organisation" hint. |
| B17 | The query cache served data up to 30 s old and never refreshed when returning to the tab (`staleTime: 30s`, `refetchOnWindowFocus: false`). | `frontend/src/main.jsx` | Fixed (section 2, R6). |
| B18 | The README described the platform view as read-only and said students can change their password. Both are outdated. | `README.md` | Fixed. |
| B19 | **Token refresh always failed (introduced during this audit, found by the router-upgrade session).** The new client sent `api.post('/auth/refresh', null)`. Because the client sets `Content-Type: application/json`, axios sent the literal body `null`, which `express.json()` rejects with `400 INVALID_JSON`. Users were signed out when the access token expired, and on reload once the access cookie had gone. | `src/api/client.js` | Fixed (`{}` body). Verified in the browser: the old body gets 400; the app's refresh succeeds repeatedly and the session continues. |
| B20 | After signing in, users always landed on their home page instead of the page they were sent away from. The `<Navigate>` for an authenticated user ran before `navigate(from)`. This was already the case before the audit. | `pages/auth/LoginPage.jsx` | Fixed (that `<Navigate>` now honours `safeRedirect(state.from)`). Verified: `/admin/rooms?page=1` → login → back on `/admin/rooms?page=1`. |

## 2. Root causes of incorrect data fetching

| # | Root cause | Effect | Fix |
| --- | --- | --- | --- |
| R1 | The base path changed to `/hostel/`, but the dev proxy and API base were not updated together. | The dev server answered API calls with HTML, so no data appeared. | The proxy covers `/hostel/api` and `/api`, and `API_BASE` is computed from `import.meta.env.BASE_URL`. |
| R2 | The client guessed the current page from the absolute URL (`window.location.pathname`) instead of the router path. | The organisation header was missing, so the wrong scope was used. | `appPath()` strips the base path. The header is sent on every non-`/super` page while an organisation is open. |
| R3 | The super-admin authorisation bypass, combined with `hostelScope()` returning `1=1` for super admins. | Organisations' data was mixed, and writes used a NULL organisation. | `authorize()` requires and validates an organisation (`400 ORGANISATION_REQUIRED`, `404 ORGANISATION_NOT_FOUND`). |
| R4 | A changed function signature with a stale caller. | Notice edits were lost. | Caller fixed. All other changed signatures in the last two commits were re-checked. |
| R5 | Authorisation data was cached in the JWT for 15 minutes. | Old role/organisation/active state was used. | The access token holds only `sub` and `sid`; everything else is loaded from the database per request. |
| R6 | Query cache defaults were tuned for fewer requests, not for freshness. | Old data stayed on screen. | `staleTime: 0`; refetch on mount, window focus and reconnect; 2-minute in-memory `gcTime`. Network errors and 5xx retry twice with backoff; 4xx (401/403/429) never retry. Mutations do not auto-retry. |
| R7 | A `localStorage` session marker decided whether the app tried to restore a session, and it could disagree with the real cookies. | Spurious "restoring session" states, or a valid session ignored. | No browser storage at all: the app asks `GET /auth/session` on load, which never returns 401, and refreshes if a refresh cookie exists. |

Loading, empty and error states were already handled per page (spinners, `EmptyState`, global error toasts). The API client now also gives clear messages for 429 (rate limited), timeouts and network failures. Cached data is cleared on sign-in, sign-out, session expiry and when switching organisation.

## 3. Database storage issues identified and fixed

| # | Issue | Fix |
| --- | --- | --- |
| D1 | Personal contact data was stored in plain text: `users.phone`, `students.guardian_name`, `students.guardian_phone`, `students.address`. | **Encrypted at rest with AES-256-GCM** (migration 26, reversible). A random IV per value and an authentication tag detect tampering. Phones also get a keyed HMAC blind index (`users.phone_hash`) so admins can still search by the full number. Columns were widened for the ciphertext. |
| D2 | Refresh tokens accumulated forever, and there was no server-side notion of a session. | New `user_sessions` table (migration 24): absolute 30-day lifetime, revocation reason, at most 10 active sessions per user. Refresh tokens belong to a session. Hourly clean-up. |
| D3 | The seed could wipe a live database. | Guarded (B9). |
| D4 | Admin-set and shared default passwords were permanent. | `users.must_change_password` and `users.password_changed_at` (migration 25). Set on admin create, import and reset; cleared when the user chooses a password. |
| D5 | The access token carried name, gender and role (personal data in every cookie). | The token now holds only user id, session id, type, issuer and audience. |
| D6 | `organisation_id` is duplicated on 12 child tables (migration 22), with nothing in the database guaranteeing it matches the parent row. | All 15 tenant-consistency checks pass on the current data, plus no wrong-gender allocations and no over-capacity rooms (18 checks in total). Every insert now takes the organisation from the session (the super admin always has one). Database-level composite foreign keys are recommended (section 11). |
| D7 | Audit-log `meta` contents. | Reviewed: no passwords, hashes or tokens are stored. Login IP addresses are kept for security; set a retention period (section 10). |

Already correct and left unchanged: refresh tokens are stored only as SHA-256 hashes. All passwords are bcrypt (`$2b$`, cost 12), and older hashes are upgraded transparently at sign-in. All SQL uses parameters (every `${...}` in services was reviewed: only whitelisted column names, aliases and fixed fragments). Imports validate every row and insert all-or-nothing in a transaction.

**No existing business data was deleted.** The only removal is the old refresh tokens (migration 24), which only forces one new sign-in. `date_of_birth`, names, emails and register numbers stay in plain text because they are searched, sorted or used in SQL (birthdays); see section 10.

## 4. Security vulnerabilities discovered

| # | Severity | Vulnerability | Status |
| --- | --- | --- | --- |
| V1 | **Critical** | Cloudflare tunnel token hardcoded as the default in `docker-compose.yml` and pushed to GitHub. Anyone with the repository can run a connector for that tunnel. | Fixed in the file. **Action needed:** revoke and rotate; the token remains in git history. |
| V2 | **Critical** | Production data wipe via `SEED_DB=true` (B9). | Fixed. |
| V3 | **High** | Super-admin role bypass and tenant mixing (B2, B4). | Fixed. |
| V4 | **High** | Shared, unchangeable student passwords allowed account takeover between students (B15). | Fixed. |
| V5 | **High** | Demo accounts and password shown on the production login page (B10). Combined with demo data in production, this gives full takeover, including the super admin. | Fixed in code. **Action needed** (item 4 above). |
| V6 | **High** | MySQL published on all host interfaces (`3307:3306`), with weak built-in password defaults. | Fixed (config): bound to `127.0.0.1` by default, passwords required. |
| V7 | Medium | CORS allowed credentials from any `*.naveenkarthim.site` subdomain, `jenkins.naveenkarthim.site` and `http(s)://localhost:*`, in production too. SameSite=Lax cookies are sent from same-site subdomains, so an XSS on any subdomain (e.g. Jenkins) could read and change all data. | Fixed: exact origins from env only. Verified. |
| V8 | Medium | No CSRF defence apart from SameSite=Lax; urlencoded form bodies were accepted. | Fixed: custom header, Origin/Referer check, JSON-only bodies. Verified. |
| V9 | Medium | Account enumeration through login timing (B5). | Fixed. |
| V10 | Medium | Tokens stayed valid after logout, deactivation or password reset (B6). | Fixed. |
| V11 | Medium | Refresh cookie at path `/` was sent with every request. Cookies were only `Secure` if the proxy reported HTTPS. | Fixed: access cookie scoped to the API path, refresh cookie to `/auth`, `Secure` always in production. |
| V12 | Medium | No per-account brute-force limit; the IP limit was shared behind proxies (B14). | Fixed: 8 failures per 15 min per account, plus a per-IP limit. Verified. |
| V13 | Low | JWT algorithm, issuer and audience not pinned (jsonwebtoken v9 already blocks `alg: none`). | Fixed: HS256, `iss`, `aud` and `typ` checked. Verified with forged tokens. |
| V14 | Low | 404 echoed the URL; error logs held SQL values; stack traces were returned whenever `NODE_ENV` was not `production`. | Fixed (logs redacted, generic messages). Stack traces remain in development only. |
| V15 | Low | The API container ran as root, and port 5173 (plain HTTP) was published to the network. | Fixed (config): `USER node`, a health check, and 5173 bound to localhost. |
| V16 | Low | `scripts/db-query.js` built a shell command from the SQL argument (command injection). `scripts/login-test.js` printed token values and defaulted to the demo super-admin password against the production URL. | Fixed: no shell, read-only by default, token values never printed, password only from an environment variable. |
| V17 | Low | A 2 MB JSON body limit applied to every route. | Fixed: 256 KB, and 2 MB only for CSV imports. |
| V18 | Info | `react-router-dom` 6.30.6 has 2 moderate advisories (GHSA-wrjc-x8rr-h8h6 backslash open redirect; GHSA-337j-9hxr-rhxg SSR hydration). Neither is exploitable here: the only dynamic redirect (`location.state.from`) is set by the app and filtered by `safeRedirect()`, and the app does not use server-side rendering. There is no fix in v6. | Fixed: upgraded to 7.18.7 (commit `a88ae03` on local branch `chore/react-router-v7`, also applied in the working tree). `npm audit`: 0 vulnerabilities. |
| V19 | Info | On this development machine, the local MySQL listens on `0.0.0.0:3306`. | Machine configuration; consider binding it to localhost. |

Checked and found safe: SQL injection (parameterised queries, whitelisted sort, validated ids and filters); XSS (no `dangerouslySetInnerHTML`/`innerHTML`/`eval`; React escapes output; API CSP `default-src 'none'`); CSV formula injection (exports prefix `=+-@` cells); IDOR between students; cross-organisation access; mass assignment (zod strips unknown fields; the organisation comes from the session); path traversal (the API serves no files); SSRF and command injection (the API makes no outbound requests and runs no processes). Uploads are CSV text inside JSON: size- and row-limited, validated, never written to disk. Downloads use `Content-Disposition: attachment` and `no-store`.

## 5. Security improvements implemented

**Authentication and sessions**
- Server-side sessions (`user_sessions`). Each request verifies the access token (HS256, issuer, audience, type), then loads the session and account and rejects revoked or expired sessions, disabled accounts and disabled organisations.
- Tokens: 15-minute access, 7-day refresh, 30-day absolute session. Refresh tokens are hashed and rotated on every refresh; replaying an old one revokes every session of that user. A 60-second grace window covers tab races.
- A new session id is issued at every login (no session fixation). There is a 10-session cap per user. Logout revokes the whole session.
- Password change revokes all other sessions and issues fresh tokens. Admin password reset or deactivation revokes every session immediately.
- First-login password change for admin-created, imported or reset accounts, with a dedicated full-screen form. Every other endpoint answers `403 PASSWORD_CHANGE_REQUIRED` until it is done.
- Password policy: 8–72 characters (checked in bytes, because bcrypt truncates beyond 72), a letter and a digit, and a common-password list.
- Constant-time sign-in behaviour; one generic message for a wrong password and for an unknown email.

**Cookies:** `HttpOnly`, `SameSite=Strict`, `Secure` in production (`COOKIE_SECURE`), path-scoped to the API (`/hostel/api/v1`; refresh only to `/hostel/api/v1/auth`). Legacy cookies at path `/` are deleted at sign-in and sign-out.

**Browser storage:** none. The `localStorage` session marker, platform-view organisation and sidebar state were removed; leftover keys from older versions are deleted on load. The platform view is remembered on the server session and restored after a reload. The TanStack Query cache is in memory only and cleared on sign-in, sign-out, expiry and organisation switch. Verified in the browser: `localStorage` and `sessionStorage` stay empty, `document.cookie` is empty, and there is no service worker.

**CSRF / CORS:** `X-Requested-With` is required on POST/PUT/PATCH/DELETE. A foreign Origin or Referer is refused, and only JSON bodies are accepted. CORS uses an exact allowlist (`CORS_ORIGINS`) with no wildcard subdomains, and localhost only in development.

**Headers:** the API sends `Cache-Control: no-store`, CSP `default-src 'none'; frame-ancestors 'none'`, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: no-referrer`, COOP, CORP, `Permissions-Policy`, HSTS (production) and `X-Request-Id`; `X-Powered-By` and ETags are off. Caddy and nginx add an SPA CSP, HSTS, `nosniff`, `DENY`, `Referrer-Policy` and `Permissions-Policy`. Fingerprinted assets (code only) are cached; the HTML shell is always revalidated.

**Encryption:** AES-256-GCM field encryption with HKDF-derived sub-keys and a versioned `enc:v1:` format (allows key rotation later). There is a blind index for phone search. A tampered ciphertext is detected and returned as `null` instead of failing the request.

**Errors and logging:** security events on stdout: `login_failed` (masked email), `login_blocked`, `access_denied`, `unknown_endpoint`, `csrf_blocked`, `cors_blocked`, `rate_limited`, `refresh_token_reuse`, `password_change_failed`. In production each event is one JSON object per line, for log shipping. In development it is one readable line (e.g. `[security] unknown endpoint · GET /hostel/api/v1/nope · 404 · ::1`). Each refusal produces exactly one event. Routine refusals are not security events: an expired cookie on the next call, a stale or rotated refresh cookie, or a pending first-login password change. They still appear in the normal access log. Passwords, tokens, cookies and SQL values are never logged. Request ids are included in 5xx responses.

**Configuration:** start-up validation of every variable. Production refuses placeholder secrets, an empty or weak DB password, and non-HTTPS origins. The JWT secrets must differ from each other. `DATA_ENCRYPTION_KEY` must decode to exactly 32 bytes.

**Deployment:** secrets only from `.env` (compose fails closed), MySQL bound to localhost, the tunnel token passed through an environment variable (not the process list), a non-root API container with a health check, real-client-IP handling in Caddy, demo seeding locked in production, and `.env` files excluded from both Docker build contexts.

## 6. API endpoint security changes

- **Inventory:** 110 endpoints across 18 routers. All were reviewed with an automated route map (method, path, authentication, roles). Every endpoint except `/health`, `/auth/login`, `/auth/refresh`, `/auth/logout` and `/auth/session` requires a valid session plus a role check, and organisation scoping in SQL. No debug or test endpoints exist, and nothing unused was found; every route is called by the frontend.
- **New:** `GET /auth/session` (page-load bootstrap; always 200, so anonymous visitors see no 401 noise) and `PUT /auth/view-organisation` (super admin only; remembers the platform view on the session).
- **Changed:**
  - `POST /auth/logout` revokes the session.
  - `PATCH /auth/password` is for staff; students may use it only for the first-login change.
  - `POST /auth/refresh` is rate-limited and detects reuse.
- **Removed:** `Authorization: Bearer` token support (cookies only), urlencoded request bodies, and the old cookie paths.
- **"Endpoints venuma?"** is the message for:
  - unknown endpoints and methods (`404`);
  - missing, invalid, expired or revoked sessions (`401`, with a machine code such as `SESSION_REVOKED`);
  - endpoints the role may not use (`403`);
  - CSRF-blocked requests.

  Business-rule refusals that a legitimate user can hit (for example "You can only manage male hostels") keep their explanatory message. Sign-in failures keep "Invalid email or password". The message never reveals whether an endpoint exists.
- **Super admin:** platform routes work across all organisations. Organisation routes need `X-Organisation-Id`, which must name an existing organisation (`400`/`404` otherwise). Student-only endpoints are refused. Other roles' headers are ignored.
- `/health` returns only `{ "status": "ok" }` (503 when the database is down).

## 7. Rate-limit and database pool configuration

**Rate limits** (in-memory store, one API process):

| Limiter | Key | Limit |
| --- | --- | --- |
| All API calls | user id (signed-in) / IP (anonymous) | 1500 / 600 per 15 min |
| Sign-in failures | IP | 50 per 15 min (successful sign-ins not counted) |
| Sign-in failures | account (hashed email) | 8 per 15 min, then 15-minute lockout |
| Token refresh | user | 60 per 15 min |
| Password change | user | 10 per 15 min |
| CSV import (`POST …/import`) | user | 60 per 15 min |
| CSV export (`GET …/export`) | user | 60 per 15 min |

Signed-in traffic is limited per user, not per IP, because students on campus Wi-Fi share one public IP. A limited request gets `429` with `Retry-After` and `RateLimit-*` headers and a JSON `RATE_LIMITED` error, and is logged.

**MySQL pool** (`backend/src/config/db.js`, all overridable via env):

| Setting | Value |
| --- | --- |
| `connectionLimit` | 10 (`DB_POOL_MAX`) |
| `maxIdle` / `idleTimeout` | 5 / 60 s: idle connections are closed |
| `queueLimit` | 200 waiting requests (`DB_QUEUE_LIMIT`); beyond that 503 with `Retry-After`, never unbounded memory |
| `connectTimeout` | 10 s |
| `enableKeepAlive` | on (10 s initial delay): dead connections are detected |
| Per-connection session | `time_zone = '+00:00'`, `max_execution_time = 15000` ms (SELECT ceiling), `innodb_lock_wait_timeout = 15` s |
| TLS | `DB_SSL=required` (+ `DB_SSL_CA`) verifies the server certificate (off by default for localhost / private Docker network) |
| Transactions | rollback failures can no longer hide the original error; the connection is always released |
| Server | `requestTimeout` 120 s, `headersTimeout` 30 s, `keepAliveTimeout` 65 s, graceful shutdown |

## 8. Files modified and created

**New:**
- Migrations: `backend/src/db/migrations/20261129000024_create_user_sessions.js`, `…25_add_must_change_password.js`, `…26_encrypt_contact_fields.js`.
- Backend: `backend/src/middleware/csrf.js`, `rateLimits.js`; `backend/src/modules/auth/sessions.js`, `tokens.js`; `backend/src/utils/fieldCrypto.js`, `personalData.js`, `securityLog.js`; `backend/.env.example`.
- Frontend: `frontend/src/pages/auth/SetPasswordPage.jsx`.
- This report.

**Modified:**

*Backend*
- Core: `app.js`, `server.js`, `config/env.js`, `config/db.js`.
- Middleware: `middleware/authenticate.js`, `authorize.js`, `errorHandler.js`; `utils/AppError.js`.
- Auth module: `controller.js`, `routes.js`, `service.js`, `validation.js`.
- Services:
  - Encryption and session revocation: `students`, `wardens`, `hostel-managers`, `organisations`, `outings`, `hostels`.
  - Bug fix: `notices`.
- Seed: `db/seeds/01_demo_data.js`.
- Docker: `Dockerfile`, `docker-entrypoint.sh`.

*Frontend*
- API client and auth state: `api/client.js`, `api/auth.js`, `context/AuthContext.jsx`, `context/PlatformViewContext.jsx`.
- Routing: `routes/ProtectedRoute.jsx`, `routes/RoleRoute.jsx`, `routes/index.jsx`.
- App, layout and pages: `main.jsx`, `components/layout/AppLayout.jsx`, `components/layout/ChangePasswordModal.jsx`, `pages/auth/LoginPage.jsx`, `pages/super-admin/OrganisationsPage.jsx`.
- Config: `vite.config.js`, `Caddyfile`, `nginx.conf`, `Dockerfile.nginx`, `.dockerignore`.

*Root*
- `docker-compose.yml`, `.env.docker.example`, `scripts/login-test.js`, `scripts/db-query.js`, `README.md`.

## 9. Tests performed and results

All API tests ran against a **separate scratch database (`hms_audit_test`)** and a second API instance (port 5055), so the regular development database kept its data. The browser tests used a second Vite server (port 5174) on the same scratch database.

| Test | Result |
| --- | --- |
| Security suite (new, 113 checks): endpoint exposure, headers, CORS, CSRF, enumeration and timing, account lockout, cookie flags, token forgery (`alg: none`, wrong secret, modified id, wrong type), logout and copied-token reuse, rotation and theft detection, absolute expiry, deactivation and admin reset, forced password change, encryption at rest (ciphertext, unique IVs, tamper detection, blind-index search), tenant isolation, IDOR, mass assignment, gender scoping, super-admin rules, SQL and operator injection, malformed JSON, payload limits, stored XSS as text, CSV formula guard | **113 / 113 passed** |
| Existing regression suites (functional: CRUD, allocation rules, imports and exports, dashboards, booking, notices, outings, platform view) | **93/93, 69/69, 55/55, 41/41 passed** |
| Connection pool: session variables on every connection, 40 parallel requests against a 1-connection pool with a 1-slot queue | **8 / 8 passed**: overflow gets 503 + `Retry-After` and no internals; recovers immediately |
| Migrations on the scratch database: all 27 up → all 27 down → all 27 up; migration 26 rolled back and re-applied on seeded rows | Passed: rollback restores the exact plain values and column sizes; re-apply encrypts again |
| Data consistency on the development database (read-only, 18 checks: tenant ids across 12 tables, wrong-gender allocations, over-capacity rooms, expired tokens) | All consistent |
| `npm audit` | backend 0, root 0, frontend 0 after the react-router 7.18.7 upgrade (V18) |
| ESLint (both apps), frontend production build | Clean; build OK. The bundle contains no demo password, no `setItem`, `sessionStorage` or IndexedDB use, and no source maps |
| Browser | Passed: sign-in (super admin, org admin, student); platform view and its restore after reload; the forced password screen end-to-end; notice edit (B3); decrypted phones and guardian details; full-number phone search; empty browser storage; HttpOnly cookies invisible to JS; super-admin redirect hint. A cold-start 400 on `/auth/refresh` was later traced to B19 and fixed. Afterwards: sign-in returns to the original page (B20), the app's own token refresh succeeds, and lint, build and audit are clean with react-router v7. |

**Changes to the old test expectations (intended behaviour changes, not regressions):**
- Requests now send `X-Requested-With`.
- A super admin without an organisation gets `400` instead of `403`.
- The test's weak default passwords (`Welcome123`) were replaced, because they are now rejected as common.
- The students year filter is expected to work again: commit `d02cf79` restored it on purpose.
- One old check compared against a list fetched before the test itself added a hostel (the known ordering artefact); it now compares organisation ids.

**Not tested here:**
- The Docker stack. Docker Desktop was not running, so `docker compose config` validated the compose file, but Caddy and nginx were not executed.
- Real TLS, HSTS and the Cloudflare → Caddy → API client-IP chain.
- MySQL TLS (`DB_SSL=required`).
- Load beyond the pool overload test.

The test scripts are in the session scratchpad, not the repository; section 11 recommends adding them to the repo.

## 10. Remaining vulnerabilities, limitations and risks

1. **Leaked tunnel token stays in git history** until it is revoked. Rewriting history (`git filter-repo` plus a force push) needs coordination with everyone who has a clone. Revoking the token is the part that matters.
2. **Encryption key management:** one key in an environment variable. Losing it loses the encrypted fields; leaking it together with a database dump exposes them. There is no automatic key rotation yet (the `enc:v1:` format allows adding it). Rolling migration 26 back needs the same key.
3. **Data still in plain text:** names, emails, register numbers, departments, dates of birth, complaint and leave text, and audit-log IP addresses. Use MySQL InnoDB tablespace encryption or an encrypted disk/volume, and encrypted backups.
4. **Rate-limit counters live in process memory:** they reset on restart and are not shared across several API instances (use a Redis store when scaling out).
5. **Per-account lockout** lets someone who knows an email lock that user out for 15 minutes (the usual trade-off against password guessing).
6. If an attacker steals a refresh token **and** uses it before the victim does, the attacker holds that session until it is signed out, the password changes, or the 30-day limit is reached. Rotation and reuse detection stop the token being used twice; they cannot tell which party is legitimate.
7. `organisation_id` consistency is enforced by the application, not by database constraints.
8. MySQL in Docker still uses the legacy `mysql_native_password` plugin, and the app user has full rights on its schema (it also runs migrations).
9. The `react-router-dom` advisories (V18) are resolved by the v7 upgrade. That change is in the working tree and on the local branch `chore/react-router-v7`; it is not committed on `main` yet.
10. The CSP allows inline *styles* (`style-src 'unsafe-inline'`), which the chart library needs; scripts are `'self'` only.
11. **Development database:** migrations 24–26 ran on your local `hostel_management` database. Its contact fields are encrypted with the key in `backend/.env` (back that up too), and all demo **students** now see the "choose your own password" screen at sign-in. Run `npm run db:reset` to return to clean demo data; the seed does not flag demo accounts. Before checking out older code, roll back migrations 24–26 first, or that code will show `enc:v1:…` values.
12. The scratch database `hms_audit_test` was left on your local MySQL. Remove it with `DROP DATABASE hms_audit_test;` when convenient.

## 11. Recommended additional improvements

1. Rotate every production secret once (tunnel token, JWT secrets, database passwords), then keep them in a secret manager rather than a plain `.env` on the server.
2. Move the security and regression suites into the repository (`backend/tests`, with a throwaway test database), and run them plus `npm audit` in CI (Jenkins) on every push.
3. Done: `react-router-dom` 7.18.7 (local branch `chore/react-router-v7`). Commit it together with, or merged into, the audit changes.
4. Add database-level composite foreign keys `(parent_id, organisation_id)` so a row can never point to another organisation's parent.
5. Use separate MySQL users: a migration user with DDL rights, and a runtime user limited to `SELECT/INSERT/UPDATE/DELETE`. Switch to `caching_sha2_password` and enable `DB_SSL=required` if the database ever leaves the private network.
6. Two-factor authentication for super admins and organisation admins, and an email-based password reset for staff.
7. Ship the `type: "security"` log lines to central logging, with alerts on `refresh_token_reuse`, bursts of `rate_limited` / `login_failed`, and `csrf_blocked`.
8. Retention jobs for `audit_logs` (for example 12 months) and for login IP addresses.
9. Pin the `cloudflare/cloudflared` image to a version. Remove the `jovial_bhabha` network alias if nothing uses it.
10. Add CSP violation reporting (`report-to`) once a collector exists.
