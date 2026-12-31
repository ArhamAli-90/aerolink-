// Security and booking tests against a real server with its own temporary database.
// Run after building the backend: node --test backend/test/api.test.js
// To test on PostgreSQL instead of H2, set AEROLINK_TEST_POSTGRES=127.0.0.1:5432 (a throwaway server, user "postgres").
const { describe, test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { execFile, spawn } = require("node:child_process");
const { promisify } = require("node:util");
const core = require("../../booking-core.js");
const { java } = require("./java.js");

const ROOT = path.join(__dirname, "..", "..");
const PASSWORD = "Testing-Pass1";
const POSTGRES = process.env.AEROLINK_TEST_POSTGRES;
const DATE = core.addDays(core.todayIso(), 40);

const postgresSql = (database, sql) => promisify(execFile)(java(), ["-cp", path.join(ROOT, "backend/lib/*"), path.join(__dirname, "PostgresSql.java"), `${POSTGRES}/${database}`, sql]);

/** Starts a server on a free port with an empty database, and stops it when the test ends. */
async function startServer(t, env = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aerolink-test-"));
  const port = 20000 + Math.floor(Math.random() * 30000);
  const database = path.basename(dir).toLowerCase().replace(/[^a-z0-9]/g, "_") + "_" + port;
  if (POSTGRES) {
    await postgresSql("postgres", `CREATE DATABASE ${database}`);
    env = { AEROLINK_DATABASE_URL: `postgresql://postgres:test@${POSTGRES}/${database}`, ...env };
  }
  const child = spawn(java(), ["-cp", [path.join(ROOT, "backend/out"), path.join(ROOT, "backend/lib/*")].join(path.delimiter), "aerolink.Server"], {
    env: { ...process.env, PORT: String(port), AEROLINK_WEB_ROOT: ROOT, AEROLINK_DB: path.join(dir, "db"), ...env }
  });
  let log = "";
  child.stderr.on("data", (d) => (log += d));
  const exited = new Promise((resolve) => child.on("exit", resolve));
  const stop = async () => {
    child.kill();
    await exited;
  };
  t.after(async () => {
    await stop();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await new Promise((resolve, reject) => {
    child.stdout.on("data", (d) => String(d).includes("running") && resolve());
    exited.then(() => reject(new Error(`Server stopped: ${log}`)));
  });
  return { port, dir, database, stop, log: () => log };
}

/** A browser of its own: keeps its cookie between calls. */
function client(server) {
  const self = { cookie: "", setCookie: "" };
  self.raw = (method, url, { body, headers = {} } = {}) =>
    new Promise((resolve, reject) => {
      const req = http.request({ host: "127.0.0.1", port: server.port, method, path: url, headers: { Host: `localhost:${server.port}`, ...(body === undefined ? {} : { "Content-Length": Buffer.byteLength(body) }), ...(self.cookie ? { Cookie: self.cookie } : {}), ...headers } }, (res) => {
        let text = "";
        res.setEncoding("utf8").on("data", (d) => (text += d)).on("end", () => {
          const set = res.headers["set-cookie"]?.[0];
          if (set) {
            self.setCookie = set;
            self.cookie = set.split(";")[0];
          }
          let data = null;
          try { data = JSON.parse(text); } catch (_) {}
          resolve({ status: res.statusCode, headers: res.headers, text, data });
        });
      });
      req.on("error", reject);
      req.end(body);
    });
  const send = (method) => (url, body = {}) => self.raw(method, url, { body: JSON.stringify(body), headers: { "Content-Type": "application/json", "X-Requested-With": "aerolink" } });
  self.get = (url) => self.raw("GET", url);
  self.post = send("POST");
  self.del = send("DELETE");
  self.login = (identifier, password, remember = false) => self.post("/api/login", { identifier, password, remember });
  return self;
}

async function passenger(server, name) {
  const c = client(server);
  const res = await c.post("/api/signup", { fullName: name, email: `${name.toLowerCase()}@example.com`, password: PASSWORD });
  assert.equal(res.status, 200, res.text);
  c.id = res.data.account.id;
  return c;
}

async function staff(server, email, password) {
  const c = client(server);
  assert.equal((await c.login(email, password)).status, 200);
  return c;
}

const admin = (server) => staff(server, "admin@aerolink.com", "admin123");
const security = (server) => staff(server, "security@aerolink.aero", "Security@737");

function order(seats, over = {}, eco = "KL") {
  const flight = core.flights("AMS", "LIS", DATE).find((f) => f.id === eco);
  const tier = core.fareTiers(flight.ecoPrice).find((t) => t.key === over.fareKey) || core.fareTiers(flight.ecoPrice)[1];
  const { total } = core.priceBreakdown({ tier, travellers: seats.length, seats, memberTier: "MEMBER" });
  return { from: "AMS", to: "LIS", date: DATE, flightId: eco, fareKey: tier.key, seats, meal: "Standard", pay: "card", total, ...over };
}

// Each test has its own server, so four can run side by side.
describe("server", { concurrency: 4 }, () => {
  test("login token is HttpOnly, hashed in the database, and dies on logout", async (t) => {
    const s = await startServer(t);
    const a = await passenger(s, "Ayesha");
    assert.match(a.setCookie, /^aerolink_session=[\w-]{43}; Path=\/; HttpOnly; SameSite=Strict; Max-Age=2592000$/);
    const session = await a.get("/api/session");
    const token = a.cookie.split("=")[1];
    assert.ok(!session.text.includes(token));
    assert.ok(!/password|hash/i.test(session.text));
    const copy = client(s);
    copy.cookie = a.cookie;
    assert.equal((await copy.get("/api/session")).data.account.id, a.id);
    await a.post("/api/logout");
    assert.equal((await copy.get("/api/session")).data.signedIn, false);
    copy.cookie = "aerolink_session=" + "A".repeat(43);
    assert.equal((await copy.post("/api/me/redeem")).status, 401);
    await s.stop();
    for (const file of fs.readdirSync(s.dir)) {
      const bytes = fs.readFileSync(path.join(s.dir, file)).toString("latin1");
      assert.ok(!bytes.includes(token), "token is not stored");
      assert.ok(!bytes.includes(PASSWORD), "password is not stored");
    }
  });

  test("logging in gives a new token, and a password change signs out other devices", async (t) => {
    const s = await startServer(t);
    const phone = await passenger(s, "Bilal");
    const laptop = client(s);
    laptop.cookie = "aerolink_session=" + "B".repeat(43);
    await laptop.login("bilal@example.com", PASSWORD);
    assert.ok(!laptop.cookie.includes("BBBB"));
    assert.ok(!laptop.setCookie.includes("Max-Age"), "without 'keep me signed in' the cookie ends with the browser");
    assert.equal((await laptop.post("/api/me/password", { current: "wrong", next: "Another-Pass2" })).status, 400);
    assert.equal((await laptop.post("/api/me/password", { current: PASSWORD, next: "short" })).status, 400);
    assert.equal((await laptop.post("/api/me/password", { current: PASSWORD, next: "Another-Pass2" })).status, 200);
    assert.ok(!laptop.setCookie.includes("Max-Age"), "a new password never makes a session last longer");
    assert.equal((await phone.post("/api/me/redeem")).status, 401);
    assert.ok((await laptop.get("/api/session")).data.account);
    assert.equal((await client(s).login("bilal@example.com", PASSWORD)).status, 401);
  });

  test("every staff and admin address refuses everyone else", async (t) => {
    const s = await startServer(t);
    const [visitor, user, guard] = [client(s), await passenger(s, "Chand"), await security(s)];
    const adminOnly = [
      ["get", "/api/admin/overview"], ["post", "/api/admin/accounts"], ["post", "/api/admin/accounts/AX-4471/status"],
      ["post", "/api/admin/accounts/ADM-001/password"], ["del", "/api/admin/accounts/AX-4471"], ["post", "/api/admin/airlines"],
      ["post", "/api/admin/airlines/AIR-KL/status"], ["del", "/api/admin/airlines/AIR-KL"]
    ];
    const staffOnly = [["get", "/api/staff/operations"], ["post", "/api/staff/verify"], ["post", "/api/staff/incidents"], ["post", "/api/staff/incidents/1000/next"], ["post", "/api/staff/bags/0412%202481"]];
    const membersOnly = [["post", "/api/me/redeem"], ["post", "/api/me/password"], ["post", "/api/me/preferences"], ["post", "/api/trips"], ["post", "/api/seats"], ["post", "/api/trips/x/seat"]];
    const body = { password: "Hacked-Pass1", state: "CLEARED", query: "a", role: "admin" };
    for (const [verb, url] of [...adminOnly, ...staffOnly, ...membersOnly]) assert.equal((await visitor[verb](url, body)).status, 401, url);
    for (const [verb, url] of [...adminOnly, ...staffOnly]) assert.equal((await user[verb](url, body)).status, 403, url);
    for (const [verb, url] of adminOnly) assert.equal((await guard[verb](url, body)).status, 403, url);
    // Nothing changed, and the attempts are on record.
    const boss = await admin(s);
    const { data } = await boss.get("/api/admin/overview");
    assert.equal(data.accounts.find((a) => a.id === "AX-4471").status, "ACTIVE");
    assert.ok(data.audit.some((e) => e.action === "ACCESS_DENIED" && e.actorId === user.id));
    assert.ok(!/hash|pbkdf2/i.test(JSON.stringify(data)));
  });

  test("staff pages are only sent to the right role", async (t) => {
    const s = await startServer(t);
    const [visitor, user, guard, boss] = [client(s), await passenger(s, "Danish"), await security(s), await admin(s)];
    const status = async (c, url) => (await c.get(url)).status;
    for (const c of [visitor, user, guard]) for (const url of ["/admin", "/admin.html", "/admin/"]) {
      const res = await c.get(url);
      assert.equal(res.status, 302, url);
      assert.equal(res.headers.location, "/index.html#login");
      assert.equal(res.text, "");
    }
    assert.equal(await status(visitor, "//admin.html"), 400);
    assert.equal(await status(boss, "/admin"), 200);
    assert.equal(await status(guard, "/security"), 200);
    assert.equal(await status(user, "/security.html"), 302);
  });

  test("one passenger cannot see or change another's trips", async (t) => {
    const s = await startServer(t);
    const [a, b] = [await passenger(s, "Erum"), await passenger(s, "Fahad")];
    const booked = await a.post("/api/trips", order(["14A"]));
    assert.equal(booked.status, 200, booked.text);
    const trip = booked.data.trips[0];
    assert.equal((await b.get("/api/session")).data.trips.length, 0);
    assert.equal((await b.get("/api/session")).data.bags.length, 0);
    for (const action of ["open", "scan", "seat"]) {
      const other = await b.post(`/api/trips/${trip.id}/${action}`, { seat: "15A" });
      const missing = await b.post(`/api/trips/TRIP-none/${action}`, { seat: "15A" });
      assert.equal(other.status, 404);
      assert.equal(other.text, missing.text);
    }
    const sold = await b.post("/api/seats", { flightNo: trip.flightNo, date: DATE });
    assert.ok(sold.data.seats.includes("14A"));
    assert.ok(!sold.text.includes(a.id) && !sold.text.includes("Erum"));
  });

  test("the server decides price, seats, points and role", async (t) => {
    const s = await startServer(t);
    const a = await passenger(s, "Ghazal");
    const refuse = async (over, status = 400) => assert.equal((await a.post("/api/trips", order(["14A"], over))).status, status, JSON.stringify(over));
    await refuse({ total: 1 }, 409);
    await refuse({ pay: "wallet" }, 409);
    await refuse({ seats: ["1A"] });
    await refuse({ seats: ["99Z"] });
    await refuse({ seats: ["14A", "14A"] });
    await refuse({ seats: [] });
    await refuse({ seats: "14A" });
    await refuse({ total: 1.5 });
    await refuse({ from: "XXX" });
    await refuse({ to: "AMS" });
    await refuse({ date: "2020-01-01" });
    await refuse({ date: "2027-99-99" });
    await refuse({ fareKey: "free" });
    await refuse({ flightId: "NOPE" }, 409);
    await refuse({ seats: ["6C"] }, 409);
    assert.equal((await a.post("/api/me/redeem")).status, 409);
    assert.equal((await a.get("/api/session")).data.trips.length, 0);

    const cheat = client(s);
    const res = await cheat.post("/api/signup", { fullName: "Hina", email: "hina@example.com", password: PASSWORD, role: "admin", points: 999999, tier: "PLATINUM" });
    assert.deepEqual([res.data.account.role, res.data.account.points, res.data.account.tier], ["user", 1200, "MEMBER"]);
  });

  test("two people cannot get the same seat, and points cannot be spent twice", async (t) => {
    const s = await startServer(t);
    const people = await Promise.all(["Imran", "Javed", "Kiran", "Laila"].map((n) => passenger(s, n)));
    const results = await Promise.all(people.map((p) => p.post("/api/trips", order(["16A"]))));
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409, 409, 409]);
    const winner = people[results.findIndex((r) => r.status === 200)];
    // 1,200 + 1,860 + 4 x 1,860 = 10,500 points: enough for exactly two rewards.
    await winner.post("/api/trips", order(["17A", "17B", "18A", "18B"]));
    const spent = await Promise.all(Array.from({ length: 6 }, () => winner.post("/api/me/redeem")));
    assert.equal(spent.filter((r) => r.status === 200).length, 2);
    const { data } = await winner.get("/api/session");
    assert.deepEqual([data.account.points, data.walletBalance, data.account.tier], [500, 50, "GOLD"]);
  });

  test("booked trip has the right times, bag and seat rules", async (t) => {
    const s = await startServer(t);
    const a = await passenger(s, "Mahnoor");
    let { data } = await a.post("/api/trips", order(["14A"], {}, "BA"));
    let trip = data.trips[0];
    assert.deepEqual([trip.depTime, trip.boardingTime, trip.fromCity, trip.toCity, trip.date], ["21:50", "21:10", "Amsterdam", "Lisbon", DATE]);
    assert.match(trip.gate, /^D\d\d$/);
    assert.match(trip.bagTag, /^\d{4} \d{4}$/);
    assert.equal(data.bags[0].bagId, trip.bagTag);
    assert.equal(data.account.points, 3060);
    assert.equal((await a.post(`/api/trips/${trip.id}/seat`, { seat: "1A" })).status, 400);
    assert.equal((await a.post(`/api/trips/${trip.id}/seat`, { seat: "12C" })).status, 409);
    ({ data } = await a.post(`/api/trips/${trip.id}/seat`, { seat: "15A" }));
    assert.deepEqual(data.trips[0].seats, ["15A"]);
    const sold = (await a.post("/api/seats", { flightNo: trip.flightNo, date: DATE })).data.seats;
    assert.ok(sold.includes("15A") && !sold.includes("14A"));

    ({ data } = await a.post("/api/trips", order(["17A"], { fareKey: "light" })));
    trip = data.trips.at(-1);
    assert.equal(trip.bagTag, "");
    assert.equal((await a.post(`/api/trips/${trip.id}/seat`, { seat: "12A" })).status, 400);
    assert.equal((await a.post(`/api/trips/${trip.id}/scan`)).status, 409);
  });

  test("guessing passwords is slowed down and reveals nothing", async (t) => {
    const s = await startServer(t);
    await passenger(s, "Nadia");
    const c = client(s);
    const time = async (id) => {
      const from = performance.now();
      const res = await c.login(id, "Wrong-Pass1");
      return { ms: performance.now() - from, status: res.status, text: res.text };
    };
    // The first login is slow on a cold server, and a busy computer adds noise: warm up, then keep the fastest of two.
    await time("warmup@example.com");
    const fastest = async (id) => {
      const [a, b] = [await time(id), await time(id)];
      return a.ms < b.ms ? a : b;
    };
    const known = await fastest("nadia@example.com");
    const unknown = await fastest("nobody@example.com");
    assert.deepEqual([known.status, known.text], [unknown.status, unknown.text]);
    assert.ok(unknown.ms > known.ms / 3, "an unknown email takes as long as a known one");
    // Sent all at once: still only five guesses get through.
    const burst = await Promise.all(Array.from({ length: 10 }, () => c.login("nadia@example.com", "Wrong-Pass1")));
    assert.equal(burst.filter((r) => r.status === 401).length, 3);
    assert.equal((await c.login("nadia@example.com", PASSWORD)).status, 429);
  });

  test("other websites, odd hosts and broken input are refused", async (t) => {
    const s = await startServer(t);
    const a = await passenger(s, "Omar");
    const json = { "Content-Type": "application/json", "X-Requested-With": "aerolink" };
    const status = async (headers, body = "{}", method = "POST", url = "/api/logout") => (await a.raw(method, url, { headers, body })).status;
    assert.equal(await status({ "Content-Type": "application/json" }), 403);
    assert.equal(await status({ "X-Requested-With": "aerolink", "Content-Type": "text/plain" }), 403);
    assert.equal(await status({ ...json, Origin: "https://evil.example" }), 403);
    assert.equal(await status({ ...json, Origin: "null" }), 403);
    assert.equal(await status({ ...json, Host: "evil.example" }), 421);
    assert.ok((await a.get("/api/session")).data.account, "still signed in");
    assert.equal(await status(json, "", "GET"), 405);
    for (const bad of ["{", "[]", "{\"a\":}", "[".repeat(5000), "{\"identifier\":5,\"password\":\"x\"}", "{\"a\":1}x"]) assert.equal(await status(json, bad, "POST", "/api/login"), 400, bad.slice(0, 30));
    assert.equal(await status(json, JSON.stringify({ identifier: "x".repeat(20000) }), "POST", "/api/login"), 413);
    const sql = await client(s).login("' OR 1=1 --", "x");
    assert.equal(sql.status, 401);
    assert.equal(s.log(), "", "no server errors");
  });

  test("only website files can be downloaded, with security headers", async (t) => {
    const s = await startServer(t);
    const c = client(s);
    for (const url of ["/AEROLINK_HANDOFF_SUMMARY.md", "/CLAUDE_CHAT_SUMMARY.md", "/README.md", "/Main.java", "/.git/config", "/.gitignore", "/backend/data/aerolink.mv.db", "/backend/src/aerolink/Seed.java",
      "/docs/SRS.md", "/tests/booking-core.test.js", "/images/../README.md", "/images/%2e%2e/README.md", "/images/airlines/..%2f..%2fREADME.md", "/%5c..%5cREADME.md", "/frames/", "/images/airlines"]) {
      assert.equal((await c.get(url)).status, 404, url);
    }
    for (const url of ["/", "/index.html", "/styles.css", "/api.js", "/boot.js", "/world-clock.js", "/icons/icon-192.png", "/images/airlines/klm-jet.jpg", "/manifest.json", "/frames/ezgif-frame-001.jpg"]) {
      const res = await c.get(url);
      assert.equal(res.status, 200, url);
      assert.match(res.headers["content-security-policy"], /script-src 'self';.*frame-ancestors 'none'/);
      assert.equal(res.headers["x-content-type-options"], "nosniff");
    }
    // Every file the pages ask for is on the list.
    for (const page of ["index.html", "admin.html", "security.html"]) {
      const html = fs.readFileSync(path.join(ROOT, page), "utf8");
      assert.ok(!/<script>|\son\w+=/.test(html), "no inline script");
      for (const [, url] of html.matchAll(/(?:src|href)="([^"#:]+)"/g)) assert.notEqual((await c.get("/" + url)).status, 404, `${page}: ${url}`);
    }
  });

  test("admin manages accounts and airlines; suspension works at once", async (t) => {
    const s = await startServer(t);
    const [boss, a] = [await admin(s), await passenger(s, "Parveen")];
    await a.post("/api/trips", order(["14A"]));
    assert.equal((await boss.post(`/api/admin/accounts/${a.id}/status`)).status, 200);
    assert.equal((await a.post("/api/me/redeem")).status, 401);
    assert.equal((await client(s).login("parveen@example.com", PASSWORD)).status, 403);
    await boss.post(`/api/admin/accounts/${a.id}/status`);
    assert.equal((await boss.post(`/api/admin/accounts/${a.id}/password`, { password: "weak" })).status, 400);
    assert.equal((await boss.post(`/api/admin/accounts/${a.id}/password`, { password: "Fresh-Pass9" })).status, 200);
    assert.equal((await client(s).login("parveen@example.com", "Fresh-Pass9")).status, 200);
    assert.equal((await boss.del("/api/admin/accounts/ADM-001")).status, 409);
    assert.equal((await boss.post("/api/admin/accounts/ADM-001/status")).status, 409);
    assert.equal((await boss.del("/api/admin/accounts/SEC-104")).status, 409);
    assert.equal((await boss.del(`/api/admin/accounts/${a.id}`)).status, 200);
    assert.ok(!(await boss.get("/api/staff/operations")).text.includes("Parveen"));

    const made = await boss.post("/api/admin/accounts", { role: "security", username: "guard2", fullName: "Guard Two", password: "Guard-Pass2" });
    assert.equal(made.status, 200, made.text);
    assert.equal((await client(s).login("guard2", "Guard-Pass2")).status, 200);
    assert.equal((await boss.post("/api/admin/accounts", { role: "user", username: "admin@aerolink.com", fullName: "Copy", password: "Guard-Pass2" })).status, 409);

    const airline = { name: "<img src=x onerror=alert(1)>", code: "TK", aircraft: "Boeing 787-9", detail: "Istanbul", flightNo: "TK 1952", baseFare: 165, badgeBg: "bg-red-600/90", accentText: "text-red-500", imageSrc: "images/airlines/ba-747.jpg" };
    assert.equal((await boss.post("/api/admin/airlines", { ...airline, imageSrc: "javascript:alert(1)" })).status, 400);
    assert.equal((await boss.post("/api/admin/airlines", { ...airline, badgeBg: "x\" onclick=\"" })).status, 400);
    const added = await boss.post("/api/admin/airlines", airline);
    assert.equal(added.status, 200, added.text);
    assert.ok(!(await client(s).get("/api/airlines")).text.includes("<img"), "HTML is escaped in answers");
    await boss.post(`/api/admin/airlines/${added.data.id}/status`);
    assert.equal((await client(s).get("/api/airlines")).data.length, 6);
    assert.equal((await boss.get("/api/airlines")).data.length, 7);
    await boss.post("/api/admin/airlines/AIR-KL/status");
    const b = await passenger(s, "Qasim");
    assert.equal((await b.post("/api/trips", order(["14A"]))).status, 409);
  });

  test("security staff can work the bag queue", async (t) => {
    const s = await startServer(t);
    const guard = await security(s);
    assert.equal((await guard.post("/api/staff/bags/EK%20440118", { state: "CLEARED" })).status, 200);
    assert.equal((await guard.post("/api/staff/bags/EK%20440118", { state: "GONE" })).status, 400);
    assert.equal((await guard.post("/api/staff/incidents", { checkpoint: "Gate D20", severity: "LOW", summary: "Test" })).status, 200);
    const { data } = await guard.get("/api/staff/operations");
    assert.equal(data.bags.find((b) => b.bagId === "EK 440118").securityState, "CLEARED");
    assert.equal(data.incidents[0].checkpoint, "Gate D20");
    await guard.post(`/api/staff/incidents/${data.incidents[0].id}/next`);
    assert.equal((await guard.get("/api/staff/operations")).data.incidents[0].status, "INVESTIGATING");
    const found = await guard.post("/api/staff/verify", { query: "04122481" });
    assert.deepEqual([found.data.bag.ownerName, found.data.person.id], ["Sophia Williams", "AX-4471"]);
    assert.ok(!/hash|points|email/i.test(JSON.stringify(found.data.person)));
    assert.equal((await guard.post("/api/staff/verify", { query: "%" })).data.bag, null);
  });

  test("public mode needs a strong admin password and has no demo accounts", async (t) => {
    const origin = { AEROLINK_ORIGIN: "https://aerolink.example" };
    await assert.rejects(startServer(t, origin), /AEROLINK_ADMIN_PASSWORD/);
    await assert.rejects(startServer(t, { ...origin, AEROLINK_ADMIN_PASSWORD: "admin123" }), /AEROLINK_ADMIN_PASSWORD/);
    const s = await startServer(t, { ...origin, AEROLINK_ADMIN_PASSWORD: "Very-Long-Secret-42" });
    const c = client(s);
    const headers = { Host: "aerolink.example", Origin: origin.AEROLINK_ORIGIN, "Content-Type": "application/json", "X-Requested-With": "aerolink" };
    const login = (identifier, password) => c.raw("POST", "/api/login", { headers, body: JSON.stringify({ identifier, password }) });
    assert.equal((await login("security@aerolink.aero", "Security@737")).status, 401);
    const ok = await login("admin@aerolink.com", "Very-Long-Secret-42");
    assert.equal(ok.status, 200);
    assert.match(c.setCookie, /^__Host-aerolink_session=.*; HttpOnly; SameSite=Strict; Secure$/);
    assert.ok(ok.headers["strict-transport-security"]);
    assert.equal((await c.get("/")).status, 421);
  });

  test("behind Fly.io every visitor has their own login limit", async (t) => {
    const origin = "https://aerolink.example";
    const s = await startServer(t, { AEROLINK_ORIGIN: origin, AEROLINK_ADMIN_PASSWORD: "Very-Long-Secret-42", AEROLINK_CLIENT_IP_HEADER: "Fly-Client-IP" });
    const c = client(s);
    const login = (ip, identifier, password) => c.raw("POST", "/api/login", {
      headers: { Host: "aerolink.example", Origin: origin, "Content-Type": "application/json", "X-Requested-With": "aerolink", "Fly-Client-IP": ip, "X-Forwarded-For": `${ip}, 66.241.0.1` },
      body: JSON.stringify({ identifier, password }),
    });
    let blocked = 0;
    for (let i = 0; i < 60 && !blocked; i++) if ((await login("203.0.113.5", `nobody${i}@example.com`, "Wrong-Pass1")).status === 429) blocked = i;
    assert.ok(blocked > 0, "one address guessing many accounts is stopped");
    assert.equal((await login("203.0.113.6", "admin@aerolink.com", "Very-Long-Secret-42")).status, 200);
  });

  test("the server recovers when a sleeping database has closed its connections", { skip: !POSTGRES }, async (t) => {
    const s = await startServer(t);
    const a = await passenger(s, "Nadia");
    await postgresSql("postgres", `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${s.database}'`);
    await new Promise((resolve) => setTimeout(resolve, 1200));
    assert.equal((await a.get("/api/session")).data.account.id, a.id);
    assert.equal(s.log(), "");
  });

  test("on Vercel the address is found, and a missing or broken database address stops the start without showing it", async (t) => {
    const vercel = { VERCEL: "1", VERCEL_PROJECT_PRODUCTION_URL: "aerolink.example", AEROLINK_ADMIN_PASSWORD: "Very-Long-Secret-42" };
    await assert.rejects(startServer(t, { ...vercel, AEROLINK_DATABASE_URL: "" }), /Set AEROLINK_DATABASE_URL/);
    await assert.rejects(startServer(t, { ...vercel, VERCEL_PROJECT_PRODUCTION_URL: "" }), /Set AEROLINK_ORIGIN/);
    await assert.rejects(startServer(t, { ...vercel, AEROLINK_DATABASE_URL: "postgresql://me:hush hush@db.example/x" }), (e) => /must look like/.test(e.message) && !/hush/.test(e.message));
  });
});
