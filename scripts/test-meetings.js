/**
 * API test for meetings: who may schedule, who they may invite, who sees what, edit / cancel rules and export.
 *
 * Run it against a SCRATCH database only: it creates meetings.
 *   DB_NAME=hms_audit_test PORT=5055 CORS_ORIGINS=http://localhost:5174 node backend/src/server.js
 *   HMS_TEST_PASSWORD=<seed password> node scripts/test-meetings.js [baseUrl]
 * Expects the demo seed (GIT with every role on for both sides, RCE as another organisation).
 */
const BASE = `${(process.argv[2] || "http://localhost:5055").replace(/\/+$/, "")}/hostel/api/v1`;
const ORIGIN = process.env.HMS_TEST_ORIGIN || "http://localhost:5174";
const PASSWORD = process.env.HMS_TEST_PASSWORD;
if (!PASSWORD) {
  console.error("Set HMS_TEST_PASSWORD to the demo seed password.");
  process.exit(1);
}

let passed = 0;
let failed = 0;
function check(name, condition, detail = "") {
  if (condition) {
    passed += 1;
    console.log(`  ok   ${name}`);
  } else {
    failed += 1;
    console.log(`  FAIL ${name}${detail ? ` (${detail})` : ""}`);
  }
}

class Client {
  constructor() {
    this.cookies = new Map();
  }

  async req(method, url, body) {
    const isForm = body instanceof FormData;
    const res = await fetch(`${BASE}${url}`, {
      method,
      headers: {
        ...(isForm ? {} : { "Content-Type": "application/json" }),
        "X-Requested-With": "XMLHttpRequest",
        Origin: ORIGIN,
        Cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; "),
      },
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    });
    for (const cookie of res.headers.getSetCookie?.() ?? []) {
      const [pair] = cookie.split(";");
      const idx = pair.indexOf("=");
      this.cookies.set(pair.slice(0, idx), pair.slice(idx + 1));
    }
    const type = res.headers.get("content-type") || "";
    const data = type.includes("json")
      ? await res.json().catch(() => null)
      : await res.arrayBuffer();
    return { status: res.status, body: data, type };
  }

  get(url) {
    return this.req("GET", url);
  }

  post(url, body) {
    return this.req("POST", url, body);
  }

  patch(url, body) {
    return this.req("PATCH", url, body);
  }

  put(url, body) {
    return this.req("PUT", url, body);
  }
}

async function signIn(email) {
  const c = new Client();
  const res = await c.post("/auth/login", { email, password: PASSWORD });
  if (res.status !== 200) throw new Error(`login ${email}: ${res.status}`);
  c.user = res.body.data.user;
  return c;
}

const hoursFromNow = (h) =>
  new Date(Date.now() + h * 3600 * 1000).toISOString();
const meeting = (title, audience, extra = {}) => ({
  title,
  location: "Conference room",
  agenda: "Test agenda",
  startsAt: hoursFromNow(24),
  endsAt: hoursFromNow(25),
  audience,
  startCode: "111111",
  endCode: "222222",
  ...extra,
});
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(64, 1),
]);
/** multipart body: n PNG photos plus fields. */
function photoForm(n, fields = {}, file = { name: "p.png", type: "image/png", data: PNG }) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  for (let i = 0; i < n; i += 1)
    form.append("photos", new Blob([file.data], { type: file.type }), `${i}-${file.name}`);
  return form;
}
/** Waits until just after an ISO time. */
const waitUntil = (iso) =>
  new Promise((r) => setTimeout(r, Math.max(0, Date.parse(iso) - Date.now() + 1000)));
const ids = (res) => (res.body?.data ?? []).map((m) => m.id);
const sees = async (client, id) =>
  ids(await client.get("/meetings?when=upcoming&limit=100")).includes(id);

(async () => {
  const admin = await signIn("admin@git.edu");
  const boysManager = await signIn("boys.manager@git.edu");
  const wardenMale = await signIn("warden.male@git.edu");
  const wardenFemale = await signIn("warden.female@git.edu");
  const messBoys = await signIn("mess.manager@git.edu");
  const messGirls = await signIn("mess.manager.girls@git.edu");
  const caretakerGirls = await signIn("caretaker@git.edu");
  const caretakerBoys = await signIn("caretaker.boys@git.edu");
  const rceAdmin = await signIn("admin@rce.edu");

  // ---- org admin
  console.log("\nOrg admin");
  const adminOptions = (await admin.get("/meetings/options")).body.data;
  check(
    "can schedule, offered five staff groups",
    adminOptions.canSchedule && adminOptions.roles.length === 5,
  );
  const created = await admin.post(
    "/meetings",
    meeting("Staff meeting", [
      { type: "role", role: "warden" },
      { type: "role", role: "mess_manager", gender: "male" },
      { type: "user", userId: caretakerGirls.user.id },
    ]),
  );
  check(
    "schedules a staff meeting",
    created.status === 200,
    `${created.status} ${JSON.stringify(created.body?.error)}`,
  );
  const staffId = created.body.data?.id;
  check(
    "summary lists groups and the person",
    /Wardens/.test(created.body.data?.audienceSummary || ""),
  );
  check("male warden sees it", await sees(wardenMale, staffId));
  check("female warden sees it", await sees(wardenFemale, staffId));
  check("boys’ mess manager sees it", await sees(messBoys, staffId));
  check("girls’ mess manager does not", !(await sees(messGirls, staffId)));
  check(
    "invited girls’ caretaker sees it",
    await sees(caretakerGirls, staffId),
  );
  check("boys’ caretaker does not", !(await sees(caretakerBoys, staffId)));
  check(
    "hostel manager not invited does not",
    !(await sees(boysManager, staffId)),
  );
  const asInvitee = (await caretakerGirls.get(`/meetings/${staffId}`)).body
    .data;
  check(
    "invitees do not see other invitees’ names",
    asInvitee && !asInvitee.audience.some((a) => a.type === "user"),
  );
  check(
    "admin cannot invite a hostel of students",
    (
      await admin.post(
        "/meetings",
        meeting("x", [{ type: "hostel", hostelId: 1 }]),
      )
    ).status === 400,
  );
  const someStudent = (await admin.get("/students?limit=1")).body.data[0];
  check(
    "admin cannot invite a student by name",
    (
      await admin.post(
        "/meetings",
        meeting("x", [
          { type: "user", userId: someStudent.userId ?? someStudent.id },
        ]),
      )
    ).status === 400,
  );

  // ---- hostel manager
  console.log("\nBoys’ hostel manager");
  const mgrOptions = (await boysManager.get("/meetings/options")).body.data;
  check(
    "offered wardens and caretakers of the boys’ side (no mess managers)",
    mgrOptions.roles.map((r) => r.role).sort().join() === "caretaker,warden" &&
      mgrOptions.roles.every((r) => r.sides.join() === "male"),
  );
  check(
    "cannot invite mess managers",
    (
      await boysManager.post(
        "/meetings",
        meeting("Mess", [{ type: "role", role: "mess_manager", gender: "male" }]),
      )
    ).status === 400,
  );
  const mgrMeeting = await boysManager.post(
    "/meetings",
    meeting("Boys’ staff", [{ type: "role", role: "warden" }]),
  );
  check("schedules for wardens", mgrMeeting.status === 200);
  const mgrId = mgrMeeting.body.data?.id;
  check(
    "stored for the boys’ side only",
    mgrMeeting.body.data?.audience?.[0]?.gender === "male",
  );
  check("male warden sees it", await sees(wardenMale, mgrId));
  check("female warden does not", !(await sees(wardenFemale, mgrId)));
  check(
    "cannot invite girls’ side staff",
    (
      await boysManager.post(
        "/meetings",
        meeting("x", [{ type: "role", role: "caretaker", gender: "female" }]),
      )
    ).status === 400,
  );
  check(
    "cannot invite the female warden by name",
    (
      await boysManager.post(
        "/meetings",
        meeting("x", [{ type: "user", userId: wardenFemale.user.id }]),
      )
    ).status === 400,
  );
  check(
    "cannot invite the girls’ hostel manager group",
    (
      await boysManager.post(
        "/meetings",
        meeting("x", [{ type: "role", role: "girls_hostel_manager" }]),
      )
    ).status === 400,
  );

  // ---- warden
  console.log("\nMale warden");
  const wOptions = (await wardenMale.get("/meetings/options")).body.data;
  check(
    "offered their hostels, no staff groups",
    wOptions.hostels.length > 0 && wOptions.roles.length === 0,
  );
  const hostel = wOptions.hostels[0];
  const found = (await wardenMale.get("/meetings/invitees?search=a")).body.data;
  check(
    "people search returns students only",
    found.length > 0 && found.every((p) => p.role === "student"),
  );
  const wMeeting = await wardenMale.post(
    "/meetings",
    meeting("Hostel meeting", [{ type: "hostel", hostelId: hostel.id }]),
  );
  check("schedules for a hostel", wMeeting.status === 200);
  const wId = wMeeting.body.data?.id;
  const residents = (
    await wardenMale.get(`/students?hostelId=${hostel.id}&limit=1`)
  ).body.data;
  const resident = await signIn(residents[0].email);
  check("a student of that hostel sees it", await sees(resident, wId));
  const femaleHostel = (await wardenFemale.get("/meetings/options")).body.data
    .hostels[0];
  const girl = await signIn(
    (await wardenFemale.get(`/students?hostelId=${femaleHostel.id}&limit=1`))
      .body.data[0].email,
  );
  check("a student of another hostel does not", !(await sees(girl, wId)));
  check(
    "cannot invite staff groups",
    (
      await wardenMale.post(
        "/meetings",
        meeting("x", [{ type: "role", role: "caretaker" }]),
      )
    ).status === 400,
  );
  check(
    "cannot invite another warden’s hostel",
    (
      await wardenMale.post(
        "/meetings",
        meeting("x", [{ type: "hostel", hostelId: femaleHostel.id }]),
      )
    ).status === 400,
  );
  const yearMeeting = await wardenMale.post(
    "/meetings",
    meeting("Year meeting", [
      { type: "year", hostelId: hostel.id, year: Number(residents[0].year) },
    ]),
  );
  check("schedules for a year", yearMeeting.status === 200);
  check(
    "the student of that year sees it",
    await sees(resident, yearMeeting.body.data?.id),
  );

  // ---- readers only
  console.log("\nRead-only roles");
  check(
    "mess manager cannot schedule",
    (
      await messBoys.post(
        "/meetings",
        meeting("x", [{ type: "role", role: "warden" }]),
      )
    ).status === 403,
  );
  check(
    "student cannot schedule",
    (
      await resident.post(
        "/meetings",
        meeting("x", [{ type: "hostel", hostelId: hostel.id }]),
      )
    ).status === 403,
  );
  check(
    "student options say no scheduling",
    (await resident.get("/meetings/options")).body.data.canSchedule === false,
  );

  // ---- edit / cancel
  console.log("\nEdit and cancel");
  const edited = await boysManager.patch(
    `/meetings/${mgrId}`,
    meeting("Boys’ staff (moved)", [
      { type: "role", role: "warden" },
      { type: "role", role: "caretaker" },
    ]),
  );
  check(
    "organiser edits",
    edited.status === 200 && edited.body.data.title.includes("moved"),
  );
  check("new group sees it after the edit", await sees(caretakerBoys, mgrId));
  check(
    "an invitee cannot edit",
    (
      await wardenMale.patch(
        `/meetings/${mgrId}`,
        meeting("Not allowed", [{ type: "role", role: "warden" }]),
      )
    ).status === 403,
  );
  check(
    "org admin cannot edit someone else’s meeting",
    (
      await admin.patch(
        `/meetings/${mgrId}`,
        meeting("Not allowed", [{ type: "role", role: "warden" }]),
      )
    ).status === 403,
  );
  check(
    "an invitee cannot cancel",
    (await wardenMale.post(`/meetings/${mgrId}/cancel`)).status === 403,
  );
  const cancelled = await admin.post(`/meetings/${mgrId}/cancel`);
  check(
    "org admin cancels any meeting",
    cancelled.status === 200 && cancelled.body.data.isCancelled === true,
  );
  check(
    "cancelling twice is refused",
    (await admin.post(`/meetings/${mgrId}/cancel`)).status === 409,
  );
  check(
    "a cancelled meeting cannot be edited",
    (
      await boysManager.patch(
        `/meetings/${mgrId}`,
        meeting("Not allowed", [{ type: "role", role: "warden" }]),
      )
    ).status === 409,
  );

  // ---- validation and isolation
  console.log("\nValidation and isolation");
  check(
    "start in the past is refused",
    (
      await admin.post(
        "/meetings",
        meeting("Past", [{ type: "role", role: "warden" }], {
          startsAt: hoursFromNow(-3),
          endsAt: hoursFromNow(-2),
        }),
      )
    ).status === 400,
  );
  check(
    "end before start is refused",
    (
      await admin.post(
        "/meetings",
        meeting("Bad", [{ type: "role", role: "warden" }], {
          endsAt: hoursFromNow(23),
        }),
      )
    ).status === 400,
  );
  check(
    "no audience is refused",
    (await admin.post("/meetings", meeting("Empty", []))).status === 400,
  );
  check(
    "another organisation gets 404",
    (await rceAdmin.get(`/meetings/${staffId}`)).status === 404,
  );
  check(
    "another organisation’s list leaves it out",
    !(await sees(rceAdmin, staffId)),
  );
  check(
    "org admin sees every meeting of the organisation",
    await sees(admin, wId),
  );

  // ---- OTPs, attendance, photos, review
  console.log("\nOTPs, attendance, photos, review");
  const soon = (m) => new Date(Date.now() + m * 60000).toISOString();
  check(
    "OTPs are required",
    (
      await wardenMale.post("/meetings", {
        ...meeting("No codes", [{ type: "hostel", hostelId: hostel.id }]),
        startCode: undefined,
        endCode: undefined,
      })
    ).status === 400,
  );
  check(
    "Start and End OTP must differ",
    (
      await wardenMale.post(
        "/meetings",
        meeting("Same codes", [{ type: "hostel", hostelId: hostel.id }], {
          startCode: "123456",
          endCode: "123456",
        }),
      )
    ).status === 400,
  );
  const pRes = await wardenMale.post(
    "/meetings",
    meeting("Proof meeting", [{ type: "hostel", hostelId: hostel.id }], {
      startsAt: soon(1),
      endsAt: soon(3),
      startCode: "424242",
      endCode: "737373",
    }),
  );
  const pId = pRes.body.data?.id;
  check(
    "warden meeting needs photo review",
    pRes.body.data?.requiresProof === true && pRes.body.data.reviewStatus === "not_submitted",
  );
  check(
    "codes are not in the meeting data",
    !JSON.stringify(pRes.body).includes("424242"),
  );
  const codes = await wardenMale.get(`/meetings/${pId}/codes`);
  check(
    "organiser sees the OTPs",
    codes.body.data?.startCode === "424242" && codes.body.data.endCode === "737373",
  );
  check(
    "attendee cannot see the OTPs",
    (await resident.get(`/meetings/${pId}/codes`)).status === 403,
  );
  check(
    "reviewer cannot see the OTPs",
    (await boysManager.get(`/meetings/${pId}/codes`)).status === 403,
  );
  const findIn = async (client, id, when = "upcoming") =>
    (await client.get(`/meetings?when=${when}&limit=100`)).body.data.find(
      (m) => m.id === id,
    );
  const asResident = await findIn(resident, pId);
  check(
    "invited student can start",
    asResident?.isInvitee === true && asResident.canAttendStart === true && !asResident.canAttendEnd,
  );
  check(
    "organiser is not an attendee",
    (await findIn(wardenMale, pId))?.isInvitee === false,
  );
  check(
    "uninvited student cannot attend",
    (
      await girl.post(`/meetings/${pId}/attend`, { purpose: "start", code: "424242" })
    ).status === 404,
  );
  check(
    "End OTP before Start refused",
    (
      await resident.post(`/meetings/${pId}/attend`, { purpose: "end", code: "737373" })
    ).status === 409,
  );
  const wrong = await resident.post(`/meetings/${pId}/attend`, {
    purpose: "start",
    code: "000000",
  });
  check(
    "wrong Start OTP refused with tries left",
    wrong.status === 400 && /tries left/.test(wrong.body?.error?.message ?? ""),
    JSON.stringify(wrong.body),
  );
  check(
    "End OTP is not accepted as Start",
    (
      await resident.post(`/meetings/${pId}/attend`, { purpose: "start", code: "737373" })
    ).status === 400,
  );
  const started = await resident.post(`/meetings/${pId}/attend`, {
    purpose: "start",
    code: "424242",
  });
  check(
    "student starts with the Start OTP",
    started.status === 200 && started.body.data?.myAttendance?.startedAt,
  );
  check(
    "cannot start twice",
    (
      await resident.post(`/meetings/${pId}/attend`, { purpose: "start", code: "424242" })
    ).status === 409,
  );
  check(
    "meeting with check-ins cannot be edited",
    (
      await wardenMale.patch(
        `/meetings/${pId}`,
        meeting("Changed", [{ type: "hostel", hostelId: hostel.id }]),
      )
    ).status === 409,
  );
  check(
    "… or cancelled",
    (await wardenMale.post(`/meetings/${pId}/cancel`)).status === 409,
  );
  const ended = await resident.post(`/meetings/${pId}/attend`, {
    purpose: "end",
    code: "737373",
  });
  check(
    "student ends with the End OTP (end window open)",
    ended.status === 200 && ended.body.data?.myAttendance?.endedAt,
    JSON.stringify(ended.body).slice(0, 200),
  );
  const att = await wardenMale.get(`/meetings/${pId}/attendance`);
  check(
    "report: 1 attended, the rest not attended",
    att.body.data?.summary.attended === 1 &&
      att.body.data.summary.invited > 1 &&
      att.body.data.summary.notAttended === att.body.data.summary.invited - 1 &&
      att.body.data.people.filter((p) => p.status === "attended").length === 1,
    JSON.stringify(att.body.data?.summary),
  );
  check(
    "report lists students with room details",
    att.body.data.people.every((p) => p.role === "student") &&
      att.body.data.people.some((p) => p.room && p.registerNo),
  );
  check(
    "report leaves out the organiser",
    !att.body.data.people.some((p) => p.userId === wardenMale.user.id),
  );
  const studentView = await findIn(resident, pId);
  check(
    "student sees no review fields",
    studentView &&
      !("reviewStatus" in studentView) &&
      !("isCancelled" in studentView) &&
      !("attendedCount" in studentView),
  );
  check(
    "side manager sees attendance",
    (await boysManager.get(`/meetings/${pId}/attendance`)).status === 200,
  );
  check(
    "student cannot see attendance list",
    (await resident.get(`/meetings/${pId}/attendance`)).status === 403,
  );

  // lock-out after 5 wrong tries (a second student)
  const resident2Email = (
    await wardenMale.get(`/students?hostelId=${hostel.id}&limit=2`)
  ).body.data[1]?.email;
  if (resident2Email) {
    const resident2 = await signIn(resident2Email);
    let last;
    for (let i = 0; i < 6; i += 1) {
      last = await resident2.post(`/meetings/${pId}/attend`, { purpose: "start", code: "999999" });
    }
    check("locked after 5 wrong tries", last.status === 429, `${last.status}`);
    check(
      "even the right code is refused while locked",
      (
        await resident2.post(`/meetings/${pId}/attend`, { purpose: "start", code: "424242" })
      ).status === 429,
    );
  }

  // photos
  check(
    "photos refused before the meeting starts",
    (
      await wardenMale.post(
        `/meetings/${(await wardenMale.post("/meetings", meeting("Later", [{ type: "hostel", hostelId: hostel.id }]))).body.data.id}/photos`,
        photoForm(1),
      )
    ).status === 409,
  );
  await waitUntil(pRes.body.data.startsAt); // photos need the meeting to have started
  check(
    "more than 5 photos refused",
    (await wardenMale.post(`/meetings/${pId}/photos`, photoForm(6))).status === 400,
  );
  check(
    "non-image refused",
    (
      await wardenMale.post(
        `/meetings/${pId}/photos`,
        photoForm(1, {}, { name: "x.png", type: "image/png", data: Buffer.from("not an image at all") }),
      )
    ).status === 400,
  );
  check(
    "PDF disguised as photo refused",
    (
      await wardenMale.post(
        `/meetings/${pId}/photos`,
        photoForm(1, {}, { name: "x.pdf", type: "application/pdf", data: Buffer.from("%PDF-1.4 hello") }),
      )
    ).status === 400,
  );
  check(
    "attendee cannot upload photos",
    (await resident.post(`/meetings/${pId}/photos`, photoForm(1))).status === 403,
  );
  const up = await wardenMale.post(`/meetings/${pId}/photos`, photoForm(1));
  check(
    "organiser uploads 1 photo → pending",
    up.status === 200 && up.body.data?.reviewStatus === "pending",
    JSON.stringify(up.body).slice(0, 200),
  );
  const up2 = await wardenMale.post(`/meetings/${pId}/photos`, photoForm(3));
  check("photos can be replaced while pending", up2.body.data?.photoCount === 3);
  const photos = await wardenMale.get(`/meetings/${pId}/photos`);
  const photoId = photos.body.data[0].id;
  const one = await boysManager.get(`/meetings/${pId}/photos/${photoId}`);
  check(
    "side manager downloads a photo",
    one.status === 200 && one.type.includes("image/png"),
  );
  check(
    "student cannot see photos",
    (await resident.get(`/meetings/${pId}/photos`)).status === 403,
  );
  const girlsManager = await signIn("girls.manager@git.edu");
  check(
    "other side manager cannot review",
    (await girlsManager.post(`/meetings/${pId}/review`, { decision: "approve" })).status >= 403,
  );
  check(
    "organiser cannot review own meeting",
    (await wardenMale.post(`/meetings/${pId}/review`, { decision: "approve" })).status === 403,
  );
  check(
    "manager's To review tab lists it",
    ids(await boysManager.get("/meetings?when=review&limit=100")).includes(pId),
  );
  check(
    "reject needs a reason",
    (await boysManager.post(`/meetings/${pId}/review`, { decision: "reject" })).status === 400,
  );
  const rejected = await boysManager.post(`/meetings/${pId}/review`, {
    decision: "reject",
    reason: "Photos are blurry",
  });
  check(
    "manager rejects with reason",
    rejected.body.data?.reviewStatus === "rejected" &&
      rejected.body.data.rejectionReason === "Photos are blurry",
  );
  const re = await wardenMale.post(`/meetings/${pId}/photos`, photoForm(2));
  check(
    "re-upload after rejection → pending",
    re.body.data?.reviewStatus === "pending" && re.body.data.photoCount === 2,
  );
  const approved = await admin.post(`/meetings/${pId}/review`, { decision: "approve" });
  check("org admin approves", approved.body.data?.reviewStatus === "approved");
  check(
    "no photo changes after approval",
    (await wardenMale.post(`/meetings/${pId}/photos`, photoForm(1))).status === 409,
  );

  // hostel manager meeting: reviewed by org admin only
  const mRes = await boysManager.post(
    "/meetings",
    meeting("Manager proof", [{ type: "role", role: "warden", gender: "male" }], {
      startsAt: soon(0.2),
      endsAt: soon(30),
    }),
  );
  const mId = mRes.body.data?.id;
  check("manager meeting needs review", mRes.body.data?.requiresProof === true);
  await waitUntil(mRes.body.data.startsAt);
  check(
    "invited warden starts the manager's meeting",
    (await wardenMale.post(`/meetings/${mId}/attend`, { purpose: "start", code: "111111" })).status === 200,
  );
  await boysManager.post(`/meetings/${mId}/photos`, photoForm(1));
  check(
    "a hostel manager cannot review another manager's meeting",
    (await girlsManager.post(`/meetings/${mId}/review`, { decision: "approve" })).status >= 403,
  );
  check(
    "org admin reviews the manager's meeting",
    (await admin.post(`/meetings/${mId}/review`, { decision: "approve" })).body.data?.reviewStatus === "approved",
  );

  // org admin meeting: OTPs too, auto-approved
  const aRes = await admin.post(
    "/meetings",
    meeting("Admin auto", [{ type: "role", role: "warden" }], { startsAt: soon(0.2), endsAt: soon(30) }),
  );
  check(
    "org admin meeting is approved automatically",
    aRes.body.data?.requiresProof === false && aRes.body.data.reviewStatus === "approved",
  );
  await waitUntil(aRes.body.data.startsAt);
  check(
    "warden attends the org admin meeting with its OTP",
    (await wardenMale.post(`/meetings/${aRes.body.data.id}/attend`, { purpose: "start", code: "111111" })).status === 200,
  );
  const aUp = await admin.post(`/meetings/${aRes.body.data.id}/photos`, photoForm(1));
  check("org admin photos stay approved", aUp.body.data?.reviewStatus === "approved");
  check(
    "nothing to review for org admin meetings",
    !ids(await admin.get("/meetings?when=review&limit=100")).includes(aRes.body.data.id),
  );

  // ---- end early, extend, cancelled hidden from students
  console.log("\nEnd early, extend, student view");
  const eRes = await wardenMale.post(
    "/meetings",
    meeting("End early", [{ type: "hostel", hostelId: hostel.id }], {
      startsAt: soon(0.1),
      endsAt: soon(60),
      startCode: "100001",
      endCode: "200002",
    }),
  );
  const eId = eRes.body.data?.id;
  check(
    "cannot end before the start",
    (await wardenMale.post(`/meetings/${eId}/end`)).status === 409,
  );
  await waitUntil(eRes.body.data.startsAt);
  await resident.post(`/meetings/${eId}/attend`, { purpose: "start", code: "100001" });
  check(
    "student's End OTP closed while the meeting runs",
    (await findIn(resident, eId))?.canAttendEnd === false,
  );
  check("student cannot end the meeting", (await resident.post(`/meetings/${eId}/end`)).status === 403);
  check(
    "reviewer cannot end the meeting",
    (await boysManager.post(`/meetings/${eId}/end`)).status === 403,
  );
  check(
    "extend to an earlier time refused",
    (await wardenMale.post(`/meetings/${eId}/extend`, { endsAt: soon(30) })).status === 400,
  );
  check(
    "reviewer cannot extend",
    (await boysManager.post(`/meetings/${eId}/extend`, { endsAt: soon(90) })).status === 403,
  );
  const ext = await wardenMale.post(`/meetings/${eId}/extend`, { endsAt: soon(90) });
  check(
    "organiser extends the end time",
    ext.status === 200 &&
      ext.body.data.extensionCount === 1 &&
      ext.body.data.originalEndsAt &&
      Date.parse(ext.body.data.endsAt) > Date.parse(ext.body.data.originalEndsAt),
    JSON.stringify(ext.body).slice(0, 200),
  );
  const seenExt = await findIn(resident, eId);
  check(
    "student sees the new end time",
    seenExt?.extendedAt && seenExt.endsAt === ext.body.data.endsAt,
  );
  check(
    "more than 24 h refused",
    (await wardenMale.post(`/meetings/${eId}/extend`, { endsAt: soon(60 * 25) })).status === 400,
  );
  const endRes = await wardenMale.post(`/meetings/${eId}/end`);
  check("organiser ends the meeting early", endRes.status === 200 && endRes.body.data.endedAt);
  check(
    "student's End OTP opens at once",
    (await findIn(resident, eId))?.canAttendEnd === true,
  );
  check(
    "no extension after ending",
    (await wardenMale.post(`/meetings/${eId}/extend`, { endsAt: soon(120) })).status === 409,
  );
  check("cannot end twice", (await wardenMale.post(`/meetings/${eId}/end`)).status === 409);
  const ended2 = await resident.post(`/meetings/${eId}/attend`, { purpose: "end", code: "200002" });
  check(
    "student completes with the End OTP",
    ended2.status === 200 && ended2.body.data.myAttendance.endedAt,
  );
  check(
    "student sees Completed (not verified yet)",
    (await findIn(resident, eId))?.stage === "completed",
  );
  check(
    "warden sees Awaiting photos",
    (await findIn(wardenMale, eId))?.stage === "awaiting_photos",
  );
  await wardenMale.post(`/meetings/${eId}/photos`, photoForm(1));
  await boysManager.post(`/meetings/${eId}/review`, { decision: "approve" });
  check(
    "student sees Meeting Verified after approval",
    (await findIn(resident, eId))?.stage === "verified",
  );
  const cRes = await wardenMale.post(
    "/meetings",
    meeting("To cancel", [{ type: "hostel", hostelId: hostel.id }]),
  );
  await wardenMale.post(`/meetings/${cRes.body.data.id}/cancel`);
  check(
    "cancelled meeting hidden from students",
    !(await sees(resident, cRes.body.data.id)) &&
      (await resident.get(`/meetings/${cRes.body.data.id}`)).status === 404,
  );
  check(
    "… but the warden still sees it as cancelled",
    (await findIn(wardenMale, cRes.body.data.id))?.stage === "cancelled",
  );

  // settings
  const st = await admin.get("/meetings/settings");
  check("settings readable", st.body.data?.startCodeMinutes >= 1);
  check(
    "warden cannot change settings",
    (
      await wardenMale.put("/meetings/settings", {
        startCodeMinutes: 5,
        endBeforeMinutes: 5,
        endAfterMinutes: 15,
      })
    ).status === 403,
  );
  check(
    "out-of-range setting refused",
    (
      await admin.put("/meetings/settings", {
        startCodeMinutes: 0,
        endBeforeMinutes: 5,
        endAfterMinutes: 15,
      })
    ).status === 400,
  );
  const saved = await admin.put("/meetings/settings", {
    startCodeMinutes: 12,
    endBeforeMinutes: 6,
    endAfterMinutes: 20,
  });
  check("org admin saves settings", saved.body.data?.startCodeMinutes === 12);
  await admin.put("/meetings/settings", st.body.data);

  // ---- export and audit
  console.log("\nExport and audit");
  const xlsx = await wardenMale.get("/meetings/export?format=xlsx");
  check(
    "Excel export",
    xlsx.status === 200 && xlsx.type.includes("spreadsheet"),
  );
  const pdf = await admin.get("/meetings/export?format=pdf");
  check("PDF export", pdf.status === 200 && pdf.type.includes("pdf"));
  const superAdmin = await signIn("super@hms.dev");
  const audit = await superAdmin.get("/audit-logs?limit=50");
  check(
    "meetings are in the audit log",
    (audit.body?.data ?? []).some((l) => l.entity === "meetings"),
    `${audit.status}`,
  );
  const actions = new Set(
    ((await superAdmin.get("/audit-logs?limit=100&entity=meetings")).body?.data ?? []).map((l) => l.action),
  );
  check(
    "proof steps audited",
    ["otp_failed", "attend_start", "attend_end", "photos_uploaded", "reject", "approve", "end", "extend"].every((a) =>
      actions.has(a),
    ),
    [...actions].join(","),
  );

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
