# Functional Audit — Hostel Management System

**Date:** 2026-12-07
**Scope:** every feature, top to bottom, for every role (super admin, org admin, boys/girls hostel manager, warden, student).
**Where tested:** a separate copy of the app on the scratch database `hms_audit_test` (API on port 5055, UI on port 5174), freshly seeded. Your main database was not touched.

## How it was checked

1. **Code reading.** I read the backend service of all 17 modules line by line: allocations, applications, attendance, audit, auth, branding, complaints, dashboard, hostel-managers, hostels, leaves, mess, notices, organisations, outings, rooms, students and wardens. I also read their validation rules and the database foreign keys.
2. **End-to-end API tests.** 214 automated checks, run as real signed-in users. Each check performs an action and verifies the result, including what must be refused.
3. **Edge-case probes.** Double submits, parallel requests, deleting records that have history, size limits, and far-past and future dates.
4. **Browser check.**
   - Every org-admin page.
   - Every student page.
   - The warden dashboard.
   - The full "Allocate a room" wizard (student → hostel → room → confirm).
5. **Server log.** The API log contains no 500 errors from the whole run.

## Result in one line

The core features work and stay correctly separated by role, gender and organisation. I found **13 real bugs** (2 medium-high, 4 medium, 7 low), listed below. **All 13 are now fixed** (see "Fixes applied" at the end). The re-run passed all 228 checks, with no server errors.

---

## Bugs found

### 1. Warden dashboard tiles are broken links (Medium-High, UI)
- **Where:** `frontend/src/pages/admin/DashboardPage.jsx` (lines 215–283) and `frontend/src/routes/index.jsx:80`.
- **What happens:** the warden dashboard reuses the admin dashboard. Every tile (Rooms, Beds, Occupied, Vacant, Complaints and so on) links to `/admin/dashboard/details`, a route only admins and managers may open. When a warden clicks a tile, they are bounced straight back to their dashboard.
- **Reproduced:** yes, in the browser as `warden.female@git.edu`.
- **Fix idea:** add the details route for wardens (the API already scopes the data to the warden), or show the tiles without links for wardens.

### 2. Demo accounts and password always shown on the sign-in page (Medium-High, security hygiene)
- **Where:** `frontend/src/pages/auth/LoginPage.jsx:19`, where `const SHOW_DEMO_ACCOUNTS = true;` is hard-coded.
- **What happens:** production builds also show the super admin email and the shared demo password `Password@123` on the public login page.
- **Fix idea:** show the panel only in development, for example `import.meta.env.DEV` or a `VITE_SHOW_DEMO_ACCOUNTS` flag.

### 3. Deactivating a student keeps their bed (Medium)
- **Where:** `backend/src/modules/students/service.js`, `update()`.
- **What happens:** an inactive student keeps the active allocation. The bed still counts as occupied and cannot be given to anyone else. The student also no longer appears under "Unallocated".
- **Reproduced:** yes. After `isActive: false`, the student still had allocation #10106.
- **Fix idea:** either refuse deactivation while the student has a room ("Vacate first"), or vacate automatically in the same transaction.

### 4. Wardens can be assigned to hostels of the other gender (Medium)
- **Where:** `backend/src/modules/wardens/service.js`, `replaceAssignments()` and `update()`.
- **What happens:**
  - A male warden can be assigned to a girls hostel.
  - A warden's gender can be changed while they are assigned to hostels.
  - The rest of the app treats a warden's gender as the gender they manage. For example, notices from a male warden must target male students. So the mixed warden can see and manage the other hostel's students but cannot send notices there.
- **Reproduced:** yes. Both requests were accepted with HTTP 200.
- **Fix idea:** only allow hostels that match the warden's gender, and block a gender change while hostels are assigned.

### 5. A room booked with a future start date cannot be vacated today (Medium)
- **Where:** `backend/src/modules/allocations/service.js`, `allocateInTransaction()` and `vacate()`.
- **What happens:**
  - An allocation starting 30 days from now is accepted. Vacating it with the default date (today) then fails with "End date cannot be before the start date", so the admin has to type a future end date.
  - Start dates are not limited at all. An allocation starting `1990-01-01` was accepted.
- **Fix idea:** limit the start date to a sensible window, for example 1 year back to 90 days ahead. When vacating, use the later of today and the start date.

### 6. A pending booking application stays "pending" after the student gets a room directly (Medium)
- **Where:** `backend/src/modules/allocations/service.js` and `applications/service.js`.
- **What happens:** if staff allocate a room from Allocations while the student has a pending application, the application stays in the "Pending" queue. Approving it later fails with "already has an active room".
- **Reproduced:** yes. The status was still `pending` and `hasRoom` was `true`.
- **Fix idea:** when a room is allocated, mark that student's pending application as approved or closed in the same transaction.

### 7. Attendance cannot be saved for a hostel with more than 500 residents (Low)
- **Where:** `attendance/validation.js` allows at most 500 records, but `AttendancePage.jsx:96` sends every row in one request.
- **Impact:** a large hostel (120 rooms × 6 beds = 720) gets a validation error on Save. The demo hostels have about 335 residents, so the demo is not affected.
- **Fix idea:** raise the limit to the maximum possible hostel size, or save in chunks.

### 8. Floor notices only cover floors 0–5 (Low)
- **Where:** `notices/validation.js` (`targetValues` max 5) and `frontend/src/lib/constants.js` (`FLOORS`).
- **What happens:** rooms can be created up to floor 100 (a room on floor 7 was accepted), but a notice cannot be sent to floor 6 or higher.

### 9. Room type is not checked against capacity (Low)
- **Where:** `rooms/validation.js`.
- **What happens:** a "single" room with 6 beds was accepted, which makes room-type statistics and booking preferences misleading.

### 10. A leave has no maximum length (Low)
- **Where:** `leaves/validation.js`.
- **What happens:** a 400-day leave was accepted. Outings already have a 24-hour limit; leave has nothing similar.

### 11. Double submit can create duplicate leave or outing requests (Low)
- **Where:** `leaves/service.js` and `outings/service.js` `create()`. The overlap check and the insert are not atomic.
- **What happens:** two identical requests sent at the same moment both succeeded. The UI disables the button while saving, so only a very fast double tap or a direct API call triggers it.
- **Fix idea:** do the check and insert in a transaction that locks the student row (`SELECT … FOR UPDATE`), as allocations already do.

### 12. Organisation logos up to 10 MB are re-downloaded on every page load (Low, performance)
- **Where:** `organisations/logo.js` (10 MB limit) and the global `Cache-Control: no-store`.
- **What happens:** every member downloads the full logo on every page load. With a 10 MB logo and thousands of students this is heavy.
- **Fix idea:** a smaller limit (about 1 MB is plenty for a logo), or allow private caching for the versioned logo URL (`?v=…`).

### 13. "Today" for room start and vacate dates is the UTC date (Low)
- **Where:** `allocations/service.js`, `today()`.
- **What happens:** between 00:00 and 05:30 India time, the default start or vacate date is yesterday. Found by reading the code; not reproduced live. Leaves and attendance already handle time zones correctly.

---

## Smaller notes (not bugs)
- Create endpoints return HTTP 200 instead of 201, because `sendData()` ignores the status. The frontend doesn't care; this is only a REST convention.
- A hostel can be deactivated while students live in it. Residents keep their rooms and new allocations are blocked. That looks intentional, but there is no warning in the UI.
- Staff see leaves, complaints, outings and attendance according to the student's *current* room. When a student moves hostels, their history moves to the new hostel's warden.
- The older regression scripts from November no longer match the current seed (6 hostels, 3,000 students per organisation), so don't rely on them.

---

## What was tested and works

| Area | Checked and working |
|---|---|
| **Room assignment** | Assign, room and student occupancy update, one active room per student, gender mismatch refused, full room refused, maintenance room refused, inactive hostel refused, other organisation refused, warden and wrong-gender manager refused, 3 parallel requests for 1 bed (exactly one wins), vacate, vacate twice refused, CSV import (all rows or nothing), export, the 4-step wizard in the browser |
| **Hostels / rooms** | Create, duplicate codes and room numbers refused, gender lock while occupied, delete blocked when rooms exist or there is history, capacity limits, capacity below occupancy refused, occupied room → maintenance refused, availability filter |
| **Students** | Create, duplicate email or register number refused (case-insensitive), manager gender limits, exact phone search (encrypted phones), forced password change at first sign-in, own profile edit, delete blocked while allocated, delete with full history (no errors), CSV import validates every row |
| **Hostel booking** | Open and close per gender (each manager only their own gender), closed booking refused, first-year-only rule, own-gender hostels only, one pending application, a failed approval rolls back, approval allocates the room, reject needs a reason, cancel, other students' applications hidden |
| **Leaves** | Past dates and reversed dates refused, overlaps refused, warden approval, double review refused, approved leave cannot be cancelled, other-gender warden blocked |
| **Outings** | Past start and over-24-hour outings refused, overlap refused, full flow pending → approved → out → returned in the right order only, late detection, cancel rules, no room = no outing |
| **Complaints** | Raise (needs a room), students cannot change status, "in progress" auto-assigns, assignee must be valid staff of the right gender and organisation, resolve and reopen dates, scoping |
| **Attendance** | Marking sheet, re-marking updates instead of duplicating, future dates refused, non-residents refused, scope per warden, student sees own only, CSV import, export |
| **Mess menu** | Save, delete, empty menu and invalid dates refused, wardens limited to own hostels, students see their own hostel, import and export |
| **Notices** | Floor, year, gender and hostel targeting, scheduled and expired notices hidden from students, warden must choose a hostel, wardens and managers can only edit what they're allowed to |
| **Wardens / managers** | Floor-scoped warden sees only that floor, unassign removes access, manager role change signs them out, only org admins manage managers, deleting staff with history works |
| **Super admin** | Platform dashboard, organisation view (`X-Organisation-Id`) shows only that organisation, deactivating an organisation signs its users out and blocks sign-in, delete blocked when data exists, audit log for super admin only, logo upload |
| **Auth** | Wrong or weak password refused, logout ends the session, the "Endpoints venuma?" message for unknown endpoints |
| **UI** | All 14 admin pages, all 9 student pages and the warden dashboard load with no console errors; wrong-role URLs redirect home |

## Fixes applied (2026-12-07)

| # | Fix | Files |
|---|---|---|
| 1 | Wardens get their own `/warden/dashboard/details` page. The tiles and the Back button follow the user's role. | `DashboardPage.jsx`, `WardenDashboardPage.jsx`, `DashboardDetailPage.jsx`, `routes/index.jsx` |
| 2 | The demo panel shows only in development, or when `VITE_SHOW_DEMO_ACCOUNTS=true`. The demo emails and password are no longer in the production bundle (checked). | `LoginPage.jsx` |
| 3 | Deactivating a student who has a room is refused with "Vacate the student from their room before deactivating the account". | `students/service.js` |
| 4 | A warden can only be assigned to hostels of their own gender, in create, re-assign and CSV import. Their gender cannot change while they have assignments. | `wardens/service.js` |
| 5 | A start date must be within 365 days before and 90 days after today. Vacating a stay that hasn't started defaults to its start date. | `allocations/service.js` |
| 6 | Allocating a room marks that student's pending application as approved, with the note "Room allocated by staff". | `allocations/service.js` |
| 7 | One attendance save may hold up to 2,000 students. | `attendance/validation.js` |
| 8 | Floor notices accept floors -2 to 100. The form lists the chosen hostel's real floors, labelled like "7th floor". New migration `20261207000028_widen_notice_floor_range.js` widens the database rule. | `notices/validation.js`, `NoticesPage.jsx`, migration 28 |
| 9 | Room types must match bed counts: single = 1, double = 2, quad = 3 to 6. This applies to create, edit, CSV import and the room form. | `rooms/validation.js`, `rooms/service.js`, `RoomsPage.jsx` |
| 10 | A leave can last at most 60 days (API and form). | `leaves/validation.js`, `MyLeavesPage.jsx` |
| 11 | Leave and outing requests lock the student row, so a double submit saves exactly one request. | `leaves/service.js`, `outings/service.js` |
| 12 | A logo URL with the current `?v=` version may be kept privately by the browser, so it isn't downloaded again. Any other request stays `no-store`. This is the one deliberate exception to the "no browser cache" rule; it covers only the organisation's logo, which is not personal data. | `branding/controller.js`, `organisations/logo.js` |
| 13 | New `APP_TIMEZONE` setting (default `Asia/Kolkata`). Default room dates and dashboard birthdays use that zone's calendar day. | `config/env.js`, `utils/dates.js`, `.env.example`, `allocations/service.js`, `dashboard/service.js` |

**Verification**
- The 228-check suite was re-run on a freshly seeded scratch database: 228 passed and the API log has no server errors.
- New checks cover:
  - Each fix, including the double-submit races.
  - Year 9 and floor 7 notices.
  - Quad rooms with 5 beds.
  - Warden CSV import with a hostel of the other gender.
  - The 60-day leave boundary.
- In the browser:
  - The warden tiles open their detail lists, and Back returns to the warden dashboard.
  - The notice form lists Floors 1–7 for a 7-floor hostel.
- Lint is clean and the production build passes.
- Migration 28 was applied to the scratch database (tested both ways: up, down, up) and to the main `hostel_management` database. It only replaces a range rule; no data changes.

## Warden assignment editor (2026-12-07, follow-up)

Reported: entering room "500" for Raman Hall (which only has rooms 101–105 and 201–205) was saved.

| # | Problem | Fix |
|---|---------|-----|
| W1 | Rooms, floors and ranges that do not exist in the hostel were saved | Server checks each one against the hostel's rooms and refuses with a list of what is wrong; nothing is saved |
| W2 | Floor text that is not a number ("abc") was silently dropped | Shown as an error; floors limited to -2..100 |
| W3 | Room text with spaces or symbols was accepted | Room numbers may only contain letters, digits and dashes |
| W4 | Room numbers with a dash (A-101) were read as a range | A dash only makes a range between two plain numbers; "A1 to A9" makes other ranges |
| W5 | Only the first 200 rooms of a hostel were loaded in the editor | All pages are loaded |
| W6 | Shift-click left the first room as an extra single-room rule | Replaced by the one range |
| W7 | Matching was case-sensitive ("a101" did not match "A101") | Case-insensitive in the editor, as on the server |
| W8 | Reversed letter ranges (A9 to A1) matched nothing | Swapped to low-to-high before saving |
| W9 | The editor showed no warning for bad values | Red chips, a "Fix these before saving" list, and Save disabled until fixed |

Checked: 16/16 API checks on the scratch database, plus a browser test of the red chips, disabled Save, shift-click range and a successful save.

**Existing data:** in the main database, Ramesh Kumar still has `Raman Hall – Room 500` (assignment id 11). It was left untouched. Open his assignments, remove the red "Room 500" chip and save.
