# HostelHub — Hostel Management System

A multi-organisation hostel management system built with **React 18 (Vite)**, **Node.js / Express 4** and **MySQL 8**.

- An **organisation** (college / institute) owns many **hostels**; every hostel is **male** or **female**.
- A student can **only** be allocated to a hostel of the same gender. This is enforced in the UI (only matching hostels/rooms are offered), in the service layer and inside the allocation transaction (`SELECT … FOR UPDATE`).
- Every list screen has an **All / Male / Female** filter, search and pagination; filters live in the URL.
- All data is scoped to the signed-in user's organisation. `organisation_id` is always taken from the JWT, never from the request body.

---

## Prerequisites

| Tool    | Version |
| ------- | ------- |
| Node.js | 20 or newer (`node -v`) |
| npm     | 9 or newer |
| MySQL   | 8.0.19 or newer, running locally or reachable over the network |

Works on Windows, macOS and Linux. No global packages are required.

## Setup (fresh clone)

```bash
# 1. Configure the backend
cp backend/.env.example backend/.env      # Windows PowerShell: Copy-Item backend/.env.example backend/.env
#    then edit backend/.env: set DB_USER / DB_PASSWORD and two long random JWT secrets

# 2. Install the root tooling (concurrently)
npm install

# 3. Install both apps, create the database, run migrations and seed demo data
npm run setup

# 4. Start API (http://localhost:5000) and web app (http://localhost:5173) together
npm run dev
```

Open **http://localhost:5173** and sign in with one of the demo accounts below.

> `npm run setup` creates the database named in `DB_NAME` (utf8mb4 / utf8mb4_unicode_ci) if it does not exist yet. The MySQL user therefore needs `CREATE` privilege, or create the database yourself first.

Generate a JWT secret with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

## Environment variables (`backend/.env`)

Copy `backend/.env.example` to `backend/.env` and fill it in. For Docker, copy `.env.docker.example` to `.env`.

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `NODE_ENV` | no | `development` | `development`, `test` or `production` |
| `PORT` | no | `5000` | API port |
| `CORS_ORIGINS` / `CORS_ORIGIN` | no | `http://localhost:5173` in dev | Exact browser origins allowed to call the API with cookies (comma separated). The SPA itself is same-origin and needs none |
| `TRUST_PROXY` | no | `loopback` (dev), `loopback, uniquelocal` (prod) | Reverse proxies trusted for the client IP (rate limits) |
| `COOKIE_SECURE` | no | `true` in production | Auth cookies only over HTTPS |
| `DB_HOST` | yes | — | MySQL host, e.g. `127.0.0.1` |
| `DB_PORT` | no | `3306` | MySQL port |
| `DB_USER` | yes | — | MySQL user |
| `DB_PASSWORD` | yes | — | MySQL password (may be empty in development; required in production) |
| `DB_NAME` | yes | — | Database name (letters, digits, `_`) |
| `DB_POOL_MAX` / `DB_QUEUE_LIMIT` | no | `25` / `10000` | Pool size and how many requests may wait for a connection (beyond that: `503`) |
| `DB_CONNECT_TIMEOUT_MS` / `DB_IDLE_TIMEOUT_MS` / `DB_QUERY_TIMEOUT_MS` | no | `10000` / `60000` / `15000` | Connect timeout, idle connection close, SELECT time limit |
| `DB_SSL` / `DB_SSL_CA` | no | `off` | `required` = TLS to MySQL with certificate verification |
| `JWT_ACCESS_SECRET` | yes | — | ≥ 32 chars, signs 15-minute access tokens |
| `JWT_REFRESH_SECRET` | yes | — | ≥ 32 chars, different from the access secret, signs 7-day refresh tokens |
| `ACCESS_TOKEN_TTL_MINUTES` | no | `15` | Access token lifetime |
| `REFRESH_TOKEN_TTL_DAYS` | no | `7` | Refresh token lifetime |
| `RATE_LIMIT_IP_REQUESTS` / `RATE_LIMIT_IP_FAILED_LOGINS` | no | `20000` / `300` | Per 15 minutes and network address: requests before signing in, and failed sign-ins. A whole hostel often shares one address |
| `SESSION_MAX_DAYS` | no | `30` | A sign-in ends after this, however often it is refreshed |
| `BCRYPT_ROUNDS` | no | `12` | bcrypt cost factor (older hashes are upgraded at the next sign-in) |
| `DATA_ENCRYPTION_KEY` | yes | — | 32 random bytes (base64 or hex). Encrypts phone numbers, guardian details and addresses. **Back it up**: without it those fields cannot be decrypted |

The API validates these with zod on start-up and exits with a readable list of problems if anything is missing or invalid (in production it also refuses example/placeholder secrets). It also checks that MySQL is reachable and that migrations have been applied, and explains what to do if not (for example *"Cannot reach MySQL at 127.0.0.1:3306 … Is the MySQL 8 server running?"*).

## Scripts

Root (`hostel-management/`):

| Script | What it does |
| --- | --- |
| `npm run dev` | Starts backend (nodemon) and frontend (Vite) together with `concurrently` |
| `npm run setup` | Installs backend + frontend dependencies, creates the DB, runs migrations and seeds |
| `npm run db:reset` | Rolls back every migration, re-runs them and re-seeds the demo data |
| `npm run lint` | ESLint for both apps |
| `npm run format` | Prettier for both apps |
| `npm run build` | Production build of the frontend (`frontend/dist`) |
| `npm start` | Starts the API without nodemon |

Backend (`backend/`): `dev`, `start`, `db:create`, `migrate`, `migrate:rollback`, `seed`, `db:setup`, `db:reset`, `lint`, `lint:fix`, `format`.

Frontend (`frontend/`): `dev`, `build`, `preview`, `lint`, `lint:fix`, `format`.

## Demo logins

Every demo account uses the password **`Password@123`**. In development builds the login page has one-click buttons that fill them in (production builds never contain them). Accounts that an admin creates, resets or imports must choose their own password at the first sign-in; the demo accounts are seeded without that requirement.

| Role | Email | Notes |
| --- | --- | --- |
| Super admin | `super@hms.dev` | Manages organisations and org admins |
| Org admin | `admin@git.edu` | Greenfield Institute of Technology (GIT) |
| Org admin | `admin@rce.edu` | Riverside College of Engineering (RCE) |
| Boys hostel manager | `boys.manager@git.edu` / `boys.manager@rce.edu` | Administers all male hostels & male students |
| Girls hostel manager | `girls.manager@git.edu` / `girls.manager@rce.edu` | Administers all female hostels & female students |
| Warden (male) | `warden.male@git.edu` / `warden.male@rce.edu` | Assigned to both male hostels (BH1, BH2) |
| Warden (female) | `warden.female@git.edu` / `warden.female@rce.edu` | Assigned to both female hostels (GH1, GH2) |
| Mess manager | `mess.manager@git.edu` (boys) / `mess.manager.girls@git.edu` (girls), same for `rce.edu` | Sets the mess menu of every hostel on their side (boys’ or girls’ hostels) |
| Caretaker | `caretaker@git.edu` (girls) / `caretaker.boys@git.edu` (boys), same for `rce.edu` | Views the rooms and students of the hostels, floors or rooms assigned to them and handles their complaints |

The super admin switches every organisation role (hostel managers, wardens, mess managers, caretakers) on or off separately for boys’ and girls’ hostels in **Edit organisation**. In the seed, mess managers and caretakers are off for HUE.
| Student (male) | `student01@git.edu` … `student20@git.edu` | 01–14 have a room, 15–20 are unallocated; `student16` has a pending hostel application, `student20` is a first-year who can apply |
| Student (female) | `student21@git.edu` … `student40@git.edu` | 21–34 have a room, 35–40 are unallocated; `student36` has a pending application, `student40` can apply |

The same student pattern exists for RCE (`student01@rce.edu` …).

Seed data per organisation: 1 org admin, 2 wardens, 2 male + 2 female hostels, 10 rooms per hostel (one under maintenance), 40 students (20 male / 20 female) with 28 active allocations and some vacated history, plus complaints, leave requests, notices (all, hostel, floor and year targeted), three days of attendance, mess menus for last, this and next month, two pending hostel applications and outings in every state (pending, approved, out and late, returned).

## Roles

| Role | Can do |
| --- | --- |
| `super_admin` | Create / edit / deactivate organisations, create and (de)activate org admins, platform overview (per-organisation stats, users by role, recent activity), audit logs, and **platform view**: open any organisation via the switcher and work in it with org-admin rights |
| `org_admin` | Hostels, rooms, wardens (and their hostel assignments), hostel managers (boys/girls), students (incl. CSV import), first-year hostel applications, allocations, mess menu, outings, complaints, leaves, attendance, notices, dashboard — for one organisation |
| `boys_hostel_manager` / `girls_hostel_manager` | Same permissions as `org_admin` (except managing hostel managers), strictly scoped to male (boys) or female (girls) hostels, students, wardens, and operations |
| `warden` | Only their assigned hostels: view residents, mark attendance, approve/reject leaves, mark students out / back for outings (outings and visitors need no approval), handle complaints, set the mess menu, publish notices for their hostels, dashboard |
| `student` | View own room, roommates and wardens, book a hostel (first-year only), see the mess menu, request outings, raise complaints, apply for / cancel leave, read notices, view attendance, edit contact details. Passwords are managed by the hostel office (a student only sets their own at the first sign-in) |

Role-based routing on the frontend (`RoleRoute`), and every API route checks role **and** organisation (`authorize` + organisation-scoped SQL in services).

## API

Base path: **`/api/v1`** (behind the production proxy, and in the Vite dev server, also **`/hostel/api/v1`**, same origin as the app)

- Success: `{ "success": true, "data": …, "meta": { "page", "limit", "total", "totalPages" } }` (`meta` on lists)
- Error: `{ "success": false, "error": { "code", "message", "details" } }`
- Status codes: `400` validation (field errors in `details`), `401` not signed in / session ended, `403` not allowed, `404` not found / outside your organisation, `409` business rule conflicts (room full, gender mismatch, duplicates…), `413` body too large, `415` non-JSON body, `429` rate limited (`Retry-After`), `503` database busy (`Retry-After`). Unknown endpoints, missing sign-in and endpoints your role may not use all answer **"Endpoints venuma?"**. Stack traces only in development.
- Every `POST`/`PUT`/`PATCH`/`DELETE` must send `X-Requested-With: XMLHttpRequest` and a JSON body (CSRF protection); the frontend's API client does this.
- List endpoints accept `?page=&limit=&search=&gender=male|female&hostelId=&status=&sort=` (`sort=field` or `sort=-field`).

| Endpoint | Methods | Roles |
| --- | --- | --- |
| `/health` | GET | public |
| `/auth/login`, `/auth/refresh`, `/auth/logout` | POST | public (login and refresh are rate-limited) |
| `/auth/session` | GET | public: who is signed in (used on page load; never 401) |
| `/auth/me` | GET | any signed-in user |
| `/auth/password` | PATCH | staff; students only for the first-login password |
| `/auth/view-organisation` | PUT `{ organisationId \| null }` | super_admin (remembers the platform view on the server) |
| `/organisations` (`/:id`, `/:id/admins`, `/:id/admins/:adminId`) | GET, POST, PATCH, DELETE | super_admin |
| `/hostels` (`/:id`) | GET · POST, PATCH, DELETE | org_admin, warden · org_admin |
| `/hostels/:id/rooms` | GET | org_admin, warden |
| `/rooms` (`/:id`) | GET · POST, PATCH, DELETE | org_admin, warden · org_admin |
| `/wardens` (`/:id`, `/:id/hostels`) | GET, POST, PATCH, PUT, DELETE | org_admin, boys_hostel_manager, girls_hostel_manager |
| `/hostel-managers` (`/:id`) | GET, POST, PATCH, DELETE | org_admin |
| `/students` (`/:id`) | GET · POST, PATCH, DELETE | org_admin, warden · org_admin |
| `/students/import` | POST `{ csv, defaultPassword }` | org_admin |
| `/students/me` | GET, PATCH | student |
| `/allocations` (`/:id`) | GET · POST | org_admin, warden · org_admin |
| `/allocations/:id/vacate` | POST | org_admin |
| `/complaints` (`/:id`) | GET · POST · PATCH | all · student · org_admin, warden |
| `/leaves` (`/:id`) | GET · POST · DELETE (cancel pending) | all · student · student |
| `/leaves/:id/review` | POST `{ status, note }` | org_admin, warden |
| `/notices` (`/:id`) | GET · POST, PATCH, DELETE | all · org_admin, warden |
| `/attendance` | GET · POST (bulk upsert) | all · org_admin, warden |
| `/attendance/sheet?hostelId=&date=` | GET | org_admin, warden |
| `/dashboard/summary?gender=` | GET | super_admin, org_admin, warden |
| `/dashboard/platform` | GET | super_admin |
| `/mess?month=YYYY-MM&hostelId=` | GET | all (students always get their own hostel) |
| `/mess/:hostelId/:date` | PUT, DELETE | org_admin, warden (own hostels) |
| `/applications` (`/:id`) | GET · POST | org_admin, student · student (first-year, no room) |
| `/applications/options` | GET | student |
| `/applications/:id/cancel` | POST | student |
| `/applications/:id/review` | POST `{ decision: approved, roomId, startDate }` or `{ decision: rejected, note }` | org_admin |
| `/outings` (`/:id`) | GET · POST | all · student (with a room, up to 24 h) |
| `/outings/:id/check-out`, `/check-in` | POST | org_admin, warden (a new outing is approved at once; `/review` is only for older pending ones) |
| `/outings/:id/cancel` | POST | student |

**Platform view.** On organisation routes a super admin sends `X-Organisation-Id: <id>` and is handled exactly like that organisation's admin (reads and writes; audit logs record the super admin). Without the header those routes answer `400 ORGANISATION_REQUIRED`; an unknown id answers `404`. The header is ignored for every other role.

**Notices "Send To".** `targetType` is `all`, `hostel` (one hostel), `floor` (one hostel + floors 0–5, 0 = ground) or `year` (years 1–5, optionally one hostel). Optional `startsAt` / `expiresAt` are ISO date-times; students only see notices that are live, match their gender, hostel, floor and year.

### Live updates (WebSocket)

Open screens refresh by themselves when something changes. The browser keeps one WebSocket to **`/hostel/api/v1/live`** (also `/api/v1/live`).

- **Messages** are only `{ "type": "leave", "id": 12 }` (`id` is `null` for several records or none). The browser then refetches through the normal API, so no record data travels on the socket. Types: `leave`, `outing`, `visitor`, `complaint`, `application`, `booking`, `allocation`, `room`, `smart-card`, `notice`, `meeting`, `attendance`, `mess`.
- **Sign-in** is the normal access cookie; the `Origin` must be this site or listed in `CORS_ORIGINS`. The server closes the socket on logout, deactivation, a revoked session, or a switched-off role or organisation.
- **Recipients** are checked for every change with the same scope rules as the REST lists (`backend/src/live/recipients.js`), and events are sent only after the database commit (`afterCommit` in `config/db.js`).
- **New kinds of records**: changes are picked up from `logAudit`. Add the entity in `live/events.js`, its rule in `live/recipients.js` and its query keys in `frontend/src/live/LiveUpdates.jsx`.
- **Not live**: edits to student, staff and hostel records, room imports, and the moment a scheduled notice starts. These appear on the next refetch.
- **Without a connection** the app works as before and reconnects in the background.
- **Reverse proxy**: it must pass WebSocket upgrades on `/hostel/api/`, keep the `Host` header, and allow at least 60 s of silence (the server pings every 25 s). Caddy and Cloudflare do this by default; `nginx.conf` has the needed headers.
- **One API process**: like the rate limits, connections live in memory. Running several API instances needs a shared channel such as Redis pub/sub.
- **Test** (scratch database only): `scripts/test-live.js`.

### Many people at once

- **Sign-ins take turns.** A password check uses one CPU core for about 0.2 s, so sign-ins per second grow with the number of cores. The server uses all cores but one (`backend/src/config/threads.js`).
- **One shared address.** A hostel's Wi-Fi often looks like a single address, so the per-address limits must allow for everybody behind it (`RATE_LIMIT_IP_REQUESTS`, `RATE_LIMIT_IP_FAILED_LOGINS`). Only failed sign-ins count towards the second one.
- **Load test** (scratch database only): `scripts/test-load.js` signs in 2,000 students from one address, opens their home pages and live updates, and keeps them using the app.

### CSV import format

Required columns: `name, email, gender, register_no, department, year`. Optional: `phone, guardian_name, guardian_phone, address, date_of_birth` (`YYYY-MM-DD`). The whole file is validated first (including duplicates inside the file and against the database); rows are inserted in a single transaction only if every row is valid. A template can be downloaded from the import dialog.

## Security

The full audit (findings, fixes, tests, remaining risks) is in [SECURITY_AUDIT.md](SECURITY_AUDIT.md).

- Passwords hashed with **bcrypt (cost 12)**; common passwords are rejected; admin-set passwords must be replaced at the first sign-in.
- **Server-side sessions.** Access token (15 min) and refresh token (7 days, max 30-day session) are JWTs in **HttpOnly, SameSite=Strict** cookies scoped to the API path (`Secure` in production). Every request re-checks the session and the account in the database, so logout, deactivation and password resets take effect immediately. Refresh tokens are stored hashed (SHA-256) and rotated; replaying an old one signs out all of that user's sessions.
- **Nothing is stored in the browser** (no localStorage / sessionStorage); API responses are `Cache-Control: no-store`; the in-memory query cache is cleared on sign-in and sign-out.
- CSRF: custom header + Origin check + JSON-only bodies on every state-changing request. CORS: exact origins only.
- Rate limits per user (signed in) or IP (anonymous), plus per-account sign-in lockout (8 failures / 15 min).
- Phone numbers, guardian details and addresses are **encrypted at rest** (AES-256-GCM); phone search uses a keyed blind index (full number only).
- `helmet` with an API-only CSP, zod validation of body, query and params on every route, parameterised SQL only, structured security logs without secrets.
- Transactions with row locks for **allocation**, **vacate** and **CSV import** (also leave review, attendance marking and warden assignment).
- Audit log rows for logins, allocations, vacates, imports and other changes.

## Database design

MySQL 8, InnoDB, `utf8mb4_unicode_ci`, snake_case plural tables, `BIGINT UNSIGNED` keys, `created_at` / `updated_at` on every table, explicit and indexed foreign keys with deliberate `ON DELETE` rules. Tables are created only through Knex migrations (`backend/src/db/migrations`, one file per table plus the view; later features are added as new migrations).

Key rules:

- **No duplicated data** — a student's hostel/room comes from their active allocation; room occupancy is computed from active allocations (`v_room_occupancy` view), never stored as a counter. A student's gender lives only in `users.gender`.
- **One active allocation per student** — a stored generated column `active_student_id = IF(status='active', student_id, NULL)` with a `UNIQUE` index.
- `CHECK` constraints: room capacity 1–6, student year 1–5, `to_date >= from_date` for leaves, allocation dates/status consistency, organisation required for every role except super admin.
- `UNIQUE`: organisation name/code, user email, `(organisation_id, code)` for hostels, `(hostel_id, room_number)` for rooms, `(organisation_id, register_no)` for students, `(hostel_id, user_id)` for warden assignments, `(student_id, date)` for attendance.

```mermaid
erDiagram
    organisations ||--o{ users : "employs / enrols"
    organisations ||--o{ hostels : owns
    organisations ||--o{ students : has
    organisations ||--o{ notices : publishes
    organisations ||--o{ audit_logs : records
    users ||--o| students : "profile of"
    users ||--o{ hostel_wardens : "assigned as warden"
    hostels ||--o{ hostel_wardens : "has wardens"
    hostels ||--o{ rooms : contains
    hostels ||--o{ complaints : receives
    hostels ||--o{ attendance : "roll call in"
    hostels ||--o{ notices : "targets (optional)"
    rooms ||--o{ allocations : "beds allocated"
    students ||--o{ allocations : "stays via"
    students ||--o{ complaints : raises
    students ||--o{ leave_requests : "applies for"
    students ||--o{ attendance : "is marked in"
    users ||--o{ allocations : "allocated_by"
    users ||--o{ complaints : "assigned_to"
    users ||--o{ leave_requests : "reviewed_by"
    users ||--o{ attendance : "marked_by"
    users ||--o{ refresh_tokens : owns
    users ||--o{ audit_logs : performs
    hostels ||--o{ mess_menus : serves
    students ||--o{ hostel_applications : "applies (first-year)"
    allocations |o--o| hostel_applications : "created by approval"
    students ||--o{ outing_requests : requests
    hostels ||--o{ outing_requests : "from"
    notices ||--o{ notice_target_values : "targets floors / years"

    organisations {
        bigint id PK
        varchar name UK
        varchar code UK
        varchar address
        varchar contact_email
        varchar contact_phone
        boolean is_active
    }
    users {
        bigint id PK
        bigint organisation_id FK "NULL only for super_admin"
        varchar name
        varchar email UK
        varchar password_hash
        enum role "super_admin|org_admin|warden|student"
        enum gender "male|female"
        varchar phone
        boolean is_active
        timestamp last_login_at
    }
    hostels {
        bigint id PK
        bigint organisation_id FK
        varchar name
        varchar code "UK with organisation_id"
        enum gender "male|female"
        varchar address
        boolean is_active
    }
    hostel_wardens {
        bigint id PK
        bigint hostel_id FK
        bigint user_id FK
    }
    rooms {
        bigint id PK
        bigint hostel_id FK
        varchar room_number "UK with hostel_id"
        smallint floor
        tinyint capacity "CHECK 1-6"
        enum room_type "single|double|triple|quad"
        enum status "active|maintenance"
    }
    students {
        bigint id PK
        bigint user_id FK,UK
        bigint organisation_id FK
        varchar register_no "UK with organisation_id"
        varchar department
        tinyint year "CHECK 1-5"
        varchar guardian_name
        varchar guardian_phone
        varchar address
        date date_of_birth
    }
    allocations {
        bigint id PK
        bigint student_id FK
        bigint room_id FK
        bigint allocated_by FK
        date start_date
        date end_date "NULL = active"
        enum status "active|vacated"
        bigint active_student_id "generated, UK"
    }
    complaints {
        bigint id PK
        bigint student_id FK
        bigint hostel_id FK
        enum category
        varchar title
        text description
        enum priority "low|medium|high"
        enum status "open|in_progress|resolved|closed"
        bigint assigned_to FK
        timestamp resolved_at
    }
    leave_requests {
        bigint id PK
        bigint student_id FK
        date from_date
        date to_date "CHECK >= from_date"
        varchar reason
        enum status "pending|approved|rejected"
        bigint reviewed_by FK
        timestamp reviewed_at
        varchar review_note
    }
    mess_menus {
        bigint id PK
        bigint hostel_id FK
        date date "UK with hostel_id"
        varchar breakfast
        varchar lunch
        varchar snacks
        varchar dinner
        varchar notes
        bigint updated_by FK
    }
    hostel_applications {
        bigint id PK
        bigint student_id FK
        bigint preferred_hostel_id FK
        enum preferred_room_type
        varchar student_note
        enum status "pending|approved|rejected|cancelled"
        bigint reviewed_by FK
        varchar review_note
        bigint allocation_id FK
        bigint pending_student_id "generated, UK"
    }
    outing_requests {
        bigint id PK
        bigint student_id FK
        bigint hostel_id FK
        varchar destination
        varchar reason
        datetime out_at
        datetime expected_return_at "CHECK > out_at"
        enum status "pending|approved|rejected|cancelled|out|returned"
        bigint reviewed_by FK
        datetime checked_out_at
        datetime returned_at
    }
    notice_target_values {
        bigint id PK
        bigint notice_id FK
        tinyint value "floor 0-5 or year 1-5"
    }
    notices {
        bigint id PK
        bigint organisation_id FK
        enum category "general|maintenance|mess|event|academic|emergency"
        enum target_type "all|hostel|floor|year"
        bigint hostel_id FK "for hostel / floor (optional for year)"
        enum audience_gender "all|male|female"
        varchar title
        text body
        boolean is_pinned
        bigint published_by FK
        datetime starts_at
        datetime expires_at
    }
    attendance {
        bigint id PK
        bigint student_id FK
        bigint hostel_id FK
        date date "UK with student_id"
        enum status "present|absent|on_leave"
        bigint marked_by FK
    }
    refresh_tokens {
        bigint id PK
        bigint user_id FK
        varchar token_hash UK
        timestamp expires_at
        timestamp revoked_at
    }
    audit_logs {
        bigint id PK
        bigint organisation_id FK
        bigint user_id FK
        varchar action
        varchar entity
        bigint entity_id
        json meta
    }
```

`v_room_occupancy` (view): `room_id, room_number, floor, room_type, room_status, hostel_id, hostel_name, organisation_id, gender, capacity, occupied, available`.

## Folder structure

```
hostel-management/
├── package.json              # dev / setup / db:reset / lint scripts (concurrently)
├── README.md
├── .gitignore
├── backend/
│   ├── package.json
│   ├── .env.example
│   ├── knexfile.js
│   ├── eslint.config.js, .prettierrc
│   └── src/
│       ├── server.js         # start-up: env + DB health check, graceful shutdown
│       ├── app.js            # express app, security middleware, routes
│       ├── config/           # env.js (zod-validated env), db.js (mysql2 pool + health check)
│       ├── db/
│       │   ├── migrations/   # one file per table + v_room_occupancy view
│       │   ├── seeds/        # demo data
│       │   ├── helpers.js    # shared migration helpers
│       │   └── createDatabase.js
│       ├── modules/          # auth, organisations, hostels, rooms, wardens, students, allocations,
│       │                     # complaints, leaves, notices, attendance, dashboard (+ audit service)
│       │                     # each: routes.js, controller.js, service.js, validation.js
│       ├── middleware/       # authenticate, authorize, validate, errorHandler
│       └── utils/            # AppError, asyncHandler, pagination, schemas, csv
└── frontend/
    ├── package.json, index.html, vite.config.js, tailwind.config.js, postcss.config.js
    ├── eslint.config.js, .prettierrc
    └── src/
        ├── main.jsx, App.jsx
        ├── routes/           # route config, ProtectedRoute, RoleRoute, navigation
        ├── api/              # axios client (cookies + auto refresh) and one file per module
        ├── hooks/            # TanStack Query hooks per module, URL filters, debounce
        ├── context/          # AuthContext
        ├── components/
        │   ├── ui/           # Button, Input, Select, Modal, Table, Badge, Card, StatCard,
        │   │                 # EmptyState, Spinner, Pagination, OccupancyBar
        │   ├── layout/       # AppLayout, Sidebar, Topbar, ChangePasswordModal
        │   └── filters/      # GenderFilter, SearchInput, FilterBar
        ├── lib/              # formatting, validation, constants, form helpers
        ├── pages/            # auth/, super-admin/, admin/, warden/, student/
        └── styles/index.css
```

Controllers only deal with `req` / `res`; all SQL lives in services and uses parameterised queries.

## Notes

- **React Router 6** is used as required. `npm audit` reports two moderate advisories for v6: one only affects server-side rendering (not used here), and one involves redirects to user-supplied paths with backslashes (the only redirect, after login, accepts plain same-app paths only). The fix requires React Router 7.
- npm 11+ asks you to approve dependency install scripts; `bcrypt` (backend) and `esbuild` (frontend) are pre-approved in each `package.json` (`allowScripts`).
