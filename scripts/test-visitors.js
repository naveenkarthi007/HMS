/**
 * API test for the Security role, girls' smart cards and visitor requests.
 *
 * Run it against a SCRATCH database only: it creates cards, visits and a Security account.
 *   DB_NAME=hms_audit_test npx knex seed:run                          (in backend/, a fresh seed)
 *   DB_NAME=hms_audit_test PORT=5055 CORS_ORIGINS=http://localhost:5174 node backend/src/server.js
 *   HMS_TEST_PASSWORD=<seed password> node scripts/test-visitors.js [baseUrl]
 * It expects a fresh seed (no smart cards yet).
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

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==",
  "base64",
);

class Client {
  constructor() {
    this.cookies = new Map();
  }

  async request(method, path, body) {
    const isForm = body instanceof FormData;
    const res = await fetch(`${BASE}${path}`, {
      method,
      headers: {
        ...(isForm ? {} : { "Content-Type": "application/json" }),
        "X-Requested-With": "XMLHttpRequest",
        Origin: ORIGIN,
        Cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; "),
      },
      body:
        body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    });
    for (const cookie of res.headers.getSetCookie?.() ?? []) {
      const [pair] = cookie.split(";");
      const idx = pair.indexOf("=");
      this.cookies.set(pair.slice(0, idx), pair.slice(idx + 1));
    }
    const type = res.headers.get("content-type") || "";
    if (!type.includes("json"))
      return {
        status: res.status,
        type,
        size: (await res.arrayBuffer()).byteLength,
      };
    return { status: res.status, type, body: await res.json() };
  }

  get(path) {
    return this.request("GET", path);
  }
  post(path, body) {
    return this.request("POST", path, body);
  }
}

async function signIn(email) {
  const client = new Client();
  const res = await client.post("/auth/login", { email, password: PASSWORD });
  if (res.status !== 200)
    throw new Error(
      `Sign-in failed for ${email}: ${res.status} ${JSON.stringify(res.body)}`,
    );
  client.user = res.body.data.user;
  return client;
}

const data = (res) => res.body?.data;
const code = (res) => res.body?.error?.code;
const details = (res) => `${res.status} ${JSON.stringify(res.body?.error)}`;
const inHours = (h) => new Date(Date.now() + h * 3600 * 1000).toISOString();

/** Card form: `{ father: ['Name', '9000000000', true] }` (the flag adds a photo). */
function cardForm(people, reason) {
  const form = new FormData();
  for (const [slot, [name, phone, withPhoto]] of Object.entries(people)) {
    form.append(`${slot}Name`, name);
    form.append(`${slot}Phone`, phone);
    if (withPhoto)
      form.append(
        `${slot}Photo`,
        new Blob([PNG], { type: "image/png" }),
        `${slot}.png`,
      );
  }
  if (reason) form.append("reason", reason);
  return form;
}

const visit = (extra) => ({ ...extra });

async function main() {
  console.log(`API: ${BASE}\n`);
  const admin = await signIn("admin@git.edu");
  const security = await signIn("security@git.edu");
  const girl = await signIn("student1501@git.edu");
  const otherGirl = await signIn("student1502@git.edu");
  const boy = await signIn("student01@git.edu");
  const wardenF = await signIn("warden.female@git.edu");
  const wardenM = await signIn("warden.male@git.edu");
  const managerF = await signIn("girls.manager@git.edu");
  const managerM = await signIn("boys.manager@git.edu");

  console.log("Security role");
  check(
    "security signs in with role security",
    security.user.role === "security",
  );
  check("security has no hostel side", !security.user.hostelGender);
  const email = `gate${Date.now()}@git.edu`;
  const made = await admin.post("/security-staff", {
    name: "Gate Two",
    email,
    password: "Gatepass@123",
    phone: "9000011111",
  });
  check(
    "org admin creates a security account without a side",
    made.status === 200,
    details(made),
  );
  const staff = await admin.get("/security-staff?limit=50");
  check(
    "security accounts are listed",
    data(staff)?.some((s) => s.email === email) && staff.body.meta.roleEnabled,
  );
  check(
    "security accounts export",
    (await admin.get("/security-staff/export?format=csv")).status === 200,
  );
  check(
    "security cannot manage accounts",
    (await security.get("/security-staff")).status === 403,
  );
  check(
    "security cannot list students",
    (await security.get("/students")).status === 403,
  );
  check(
    "security cannot list card requests",
    (await security.get("/smart-cards/requests")).status === 403,
  );

  console.log("\nSmart card");
  const noCard = await girl.post("/visitors", visit({ personId: 1 }));
  check(
    "girl without a card cannot request a visitor",
    code(noCard) === "NO_SMART_CARD",
    code(noCard),
  );
  const gateNoCard = await security.post(
    "/visitors",
    visit({
      studentId: (await girl.get("/smart-cards/mine")).body.data.student.id,
      personId: 1,
    }),
  );
  check(
    "nor can security for her",
    code(gateNoCard) === "NO_SMART_CARD",
    code(gateNoCard),
  );
  check(
    "boys have no smart card",
    (await boy.get("/smart-cards/mine")).status === 403,
  );
  check(
    "boys cannot submit one",
    (
      await boy.post(
        "/smart-cards/requests",
        cardForm({ student: ["Boy", "9000000001", true] }),
      )
    ).status === 403,
  );

  const onlyFather = await girl.post(
    "/smart-cards/requests",
    cardForm({
      student: ["Girl One", "9000000001", true],
      father: ["Dad One", "9000000002", true],
    }),
  );
  check(
    "one parent without a guardian is refused",
    onlyFather.status === 400,
    `${onlyFather.status}`,
  );
  const bad = new FormData();
  bad.append("studentName", "Girl One");
  bad.append("studentPhone", "9000000001");
  bad.append(
    "studentPhoto",
    new Blob(["<svg/>"], { type: "image/png" }),
    "x.png",
  );
  check(
    "a file that is not an image is refused",
    (await girl.post("/smart-cards/requests", bad)).status === 400,
  );

  const full = () =>
    cardForm({
      student: ["Girl One", "9000000001", true],
      father: ["Dad One", "9000000002", true],
      mother: ["Mum One", "9000000003", true],
    });
  const submitted = await girl.post("/smart-cards/requests", full());
  check(
    "student submits her card without a guardian",
    submitted.status === 200,
    details(submitted),
  );
  check(
    "the first card is issued without approval",
    data(await girl.get("/smart-cards/mine")).issued === true,
  );
  const first = data(
    await wardenF.get(`/smart-cards/requests/${data(submitted).id}`),
  );
  check(
    "there is nothing to approve on it",
    first?.status === "approved" && first.canReview === false,
  );

  const review = (client, id, decision = "approved", note) =>
    client.post(`/smart-cards/requests/${id}/review`, { decision, note });
  const added = await girl.post(
    "/smart-cards/requests",
    cardForm({ guardian: ["Aunt One", "9000000004", true] }, "Add guardian"),
  );
  check("a later change needs approval", added.status === 200, details(added));
  const requestId = data(added).id;
  check(
    "a second submission is refused while one is open",
    (await girl.post("/smart-cards/requests", full())).status !== 200,
  );
  check(
    "guardian is not on the card yet",
    data(await girl.get("/smart-cards/mine")).people.length === 3,
  );
  check(
    "manager cannot approve before the warden",
    (await review(managerF, requestId)).status === 403,
  );
  check(
    "boys warden cannot see it",
    (await review(wardenM, requestId)).status === 404,
  );
  check(
    "boys manager cannot approve it",
    (await review(managerM, requestId)).status === 403,
  );
  check(
    "org admin cannot skip the warden",
    (await review(admin, requestId)).status === 403,
  );
  check(
    "warden sees it as hers to review",
    data(await wardenF.get(`/smart-cards/requests/${requestId}`))?.canReview ===
      true,
  );
  check(
    "rejecting needs a note",
    (await review(wardenF, requestId, "rejected")).status === 400,
  );
  check(
    "warden approves",
    data(await review(wardenF, requestId))?.status === "pending_manager",
  );
  check(
    "still not on the card",
    data(await girl.get("/smart-cards/mine")).people.length === 3,
  );
  check(
    "warden cannot approve twice",
    (await review(wardenF, requestId)).status === 403,
  );
  check(
    "girls manager approves",
    data(await review(managerF, requestId))?.status === "approved",
  );

  let card = data(await girl.get("/smart-cards/mine"));
  check(
    "card is issued with name and number",
    card.issued &&
      card.people.length === 4 &&
      card.people[1].name === "Dad One" &&
      card.people[1].phone === "9000000002",
  );
  const father = card.people.find((p) => p.slot === "father");
  check(
    "student reads her photo",
    (await girl.get(`/smart-cards/photos/${father.id}`)).type === "image/png",
  );
  check(
    "another student cannot",
    (await otherGirl.get(`/smart-cards/photos/${father.id}`)).status === 404,
  );
  check(
    "security reads an issued photo",
    (await security.get(`/smart-cards/photos/${father.id}`)).status === 200,
  );
  check(
    "boys warden cannot",
    (await wardenM.get(`/smart-cards/photos/${father.id}`)).status === 404,
  );
  check(
    "security reads the card",
    data(await security.get(`/smart-cards/students/${card.student.id}`))?.people
      .length === 4,
  );

  console.log("\nReplacing");
  check(
    "replacement needs a reason",
    (
      await girl.post(
        "/smart-cards/requests",
        cardForm({ father: ["Dad One", "9000000002", true] }),
      )
    ).status === 400,
  );
  const replaced = await girl.post(
    "/smart-cards/requests",
    cardForm({ father: ["Dad One", "9111111111", true] }, "New photo"),
  );
  check("replacement is accepted", replaced.status === 200, details(replaced));
  const fatherNow = async () =>
    data(await girl.get("/smart-cards/mine")).people.find(
      (p) => p.slot === "father",
    );
  check("old photo stays while waiting", (await fatherNow()).id === father.id);
  await review(wardenF, data(replaced).id);
  check(
    "old photo stays after the warden only",
    (await fatherNow()).id === father.id,
  );
  await review(managerF, data(replaced).id);
  const newFather = await fatherNow();
  check(
    "new photo and number after both approve",
    newFather.id !== father.id && newFather.phone === "9111111111",
  );
  check(
    "security no longer reads the old photo",
    (await security.get(`/smart-cards/photos/${father.id}`)).status === 404,
  );
  check(
    "the old entry is kept in history",
    (await girl.get(`/smart-cards/photos/${father.id}`)).status === 200,
  );
  const numberOnly = await girl.post(
    "/smart-cards/requests",
    cardForm({ mother: ["Mum One", "9222222222", false] }, "New number"),
  );
  check(
    "a number-only change keeps the photo",
    numberOnly.status === 200,
    details(numberOnly),
  );
  await review(wardenF, data(numberOnly).id, "rejected", "Wrong number");
  card = data(await girl.get("/smart-cards/mine"));
  check(
    "a rejection changes nothing",
    card.people.find((p) => p.slot === "mother").phone === "9000000003" &&
      card.rejected?.wardenNote === "Wrong number",
  );

  console.log("\nGirls visitor");
  const self = card.people.find((p) => p.slot === "student");
  check(
    "the student cannot visit herself",
    (await girl.post("/visitors", visit({ personId: self.id }))).status === 400,
  );
  const asked = await girl.post(
    "/visitors",
    visit({ personId: newFather.id, visitorName: "Someone Else" }),
  );
  check(
    "she picks a person on the card",
    asked.status === 200 &&
      data(asked).visitorName === "Dad One" &&
      data(asked).relation === "father",
    details(asked),
  );
  const v1 = data(asked).id;
  check(
    "a second open request for the same visitor is refused",
    (await girl.post("/visitors", visit({ personId: newFather.id }))).status ===
      409,
  );
  const decide = (client, id, decision = "approved") =>
    client.post(`/visitors/${id}/review`, { decision });
  check(
    "boys warden cannot approve",
    (await decide(wardenM, v1)).status === 404,
  );
  check(
    "girls manager cannot approve while wardens are on",
    (await decide(managerF, v1)).status === 403,
  );
  check("security cannot approve", (await decide(security, v1)).status === 403);
  check(
    "security cannot check in before approval",
    (await security.post(`/visitors/${v1}/check-in`, { faceVerified: true }))
      .status === 409,
  );
  check(
    "warden approves",
    data(await decide(wardenF, v1))?.status === "approved",
  );
  check(
    "check-in needs the face check",
    (await security.post(`/visitors/${v1}/check-in`, {})).status === 400,
  );
  const race = await Promise.all(
    [1, 2, 3].map(() =>
      security.post(`/visitors/${v1}/check-in`, { faceVerified: true }),
    ),
  );
  check(
    "parallel check-ins let one through",
    race.filter((r) => r.status === 200).length === 1,
    race.map((r) => r.status).join(),
  );
  check(
    "check-out records the time and guard",
    data(await security.post(`/visitors/${v1}/check-out`))?.checkedOutByName ===
      "GIT Security",
  );
  check(
    "cannot check out twice",
    (await security.post(`/visitors/${v1}/check-out`)).status === 409,
  );

  console.log("\nBoys visitor");
  const boyBody = {
    visitorName: "Uncle Raj",
    visitorPhone: "9000000009",
    relation: "relative",
  };
  check(
    "a boy must name the visitor",
    (await boy.post("/visitors", visit({}))).status === 400,
  );
  const asked2 = await boy.post("/visitors", visit(boyBody));
  check("a boy needs no smart card", asked2.status === 200, details(asked2));
  const v2 = data(asked2).id;
  check(
    "girls warden cannot see it",
    (await decide(wardenF, v2)).status === 404,
  );
  check(
    "boys warden approves",
    data(await decide(wardenM, v2))?.status === "approved",
  );
  check(
    "check-in needs an ID",
    (await security.post(`/visitors/${v2}/check-in`, { faceVerified: true }))
      .status === 400,
  );
  check(
    "a full ID number is refused",
    (
      await security.post(`/visitors/${v2}/check-in`, {
        idType: "aadhaar",
        idLast4: "123456789012",
      })
    ).status === 400,
  );
  const entry = await security.post(`/visitors/${v2}/check-in`, {
    idType: "aadhaar",
    idLast4: "1234",
  });
  check(
    "check-in stores the last four only",
    data(entry)?.idLast4 === "1234" && data(entry)?.status === "inside",
    details(entry),
  );
  check(
    "student cannot cancel once inside",
    (await boy.post(`/visitors/${v2}/cancel`)).status === 409,
  );

  console.log("\nSecurity raises the request");
  const found = data(await security.get("/visitors/students?search=GIT"));
  check("security finds students", found?.length > 0);
  const byGate = await security.post(
    "/visitors",
    visit({ studentId: card.student.id, personId: self.id }),
  );
  check(
    "still only people on the card",
    byGate.status === 400,
    `${byGate.status}`,
  );
  const mother = card.people.find((p) => p.slot === "mother");
  const gate = await security.post(
    "/visitors",
    visit({ studentId: card.student.id, personId: mother.id }),
  );
  check(
    "security raises it for a girl; no approval needed",
    data(gate)?.status === "approved" && data(gate)?.createdVia === "security",
    details(gate),
  );
  const boyMine = data(await boy.get("/visitors"));
  const boyStudent = boyMine[0].studentId;
  const gate2 = await security.post(
    "/visitors",
    visit({ ...boyBody, visitorName: "Cousin Anu", studentId: boyStudent }),
  );
  check(
    "security raises it for a boy",
    data(gate2)?.status === "approved" &&
      data(gate2)?.createdVia === "security",
    details(gate2),
  );
  check(
    "the student sees it",
    data(await boy.get("/visitors")).some((v) => v.id === data(gate2).id),
  );
  check(
    "there is nothing for the warden to decide",
    (await decide(wardenM, data(gate2).id, "rejected")).status === 409,
  );
  check(
    "security checks the visitor in straight away",
    data(
      await security.post(`/visitors/${data(gate2).id}/check-in`, {
        idType: "voter_id",
        idLast4: "AB12",
      }),
    )?.status === "inside",
  );
  const refused = data(
    await boy.post("/visitors", visit({ ...boyBody, visitorName: "Not Today" })),
  );
  check("a student's own request still waits", refused?.status === "pending");
  await decide(wardenM, refused.id, "rejected");
  check(
    "a rejected visit cannot check in",
    (
      await security.post(`/visitors/${refused.id}/check-in`, {
        idType: "voter_id",
        idLast4: "AB12",
      })
    ).status === 409,
  );
  check(
    "student cancels an open request",
    data(await girl.post(`/visitors/${data(gate).id}/cancel`))?.status ===
      "cancelled",
  );

  console.log("\nVisitor log");
  const girlRows = data(await girl.get("/visitors?limit=100"));
  check(
    "a student sees only her own visits",
    girlRows.every((v) => v.studentId === card.student.id),
  );
  check(
    "another student cannot cancel it",
    (await otherGirl.post(`/visitors/${v1}/cancel`)).status === 404,
  );
  const mLog = data(await managerM.get("/visitors?limit=100"));
  check(
    "boys manager sees boys only",
    mLog.length > 0 && mLog.every((v) => v.gender === "male"),
  );
  const secLog = data(await security.get("/visitors?limit=100"));
  check(
    "security sees both sides",
    secLog.some((v) => v.gender === "male") &&
      secLog.some((v) => v.gender === "female"),
  );
  const todays = await security.get(
    `/visitors?includeInside=true&from=${encodeURIComponent(inHours(-12))}&to=${encodeURIComponent(inHours(12))}`,
  );
  check(
    "today list works",
    todays.status === 200 && data(todays).some((v) => v.id === v2),
  );
  for (const format of ["csv", "xlsx", "pdf"]) {
    check(
      `log exports as ${format}`,
      (await wardenM.get(`/visitors/export?format=${format}`)).status === 200,
    );
  }
  check(
    "students cannot export",
    (await boy.get("/visitors/export")).status === 403,
  );

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
