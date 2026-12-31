// Run: node --test tests/booking-core.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const c = require("../booking-core.js");

const DATE = "2027-01-12";
const flight = (from, to, id = "KL", cabin) => c.flights(from, to, DATE, cabin).find((f) => f.id === id);
const tier = (key, eco = 200) => c.fareTiers(eco).find((t) => t.key === key);
// A booked trip as the server returns it.
const book = (over = {}) => {
  const f = flight("AMS", "LIS");
  return { depAt: f.depAt, arrAt: f.arrAt, fareKey: "flex", seats: ["12A"], seatPaid: [0], ...over };
};

test("calendar maths survives month, year and leap boundaries", () => {
  assert.equal(c.addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(c.addMonths("2026-12", 1), "2027-01");
  assert.equal(c.monthDays("2028-02").length, 29);
  assert.equal(c.leadingBlanks("2026-09"), 1); // 1 Sep 2026 is a Tuesday
  assert.equal(c.formatDate("2026-09-11", true), "Fri 11 Sep 2026");
});

test("arrival uses the destination's clock and marks the next day", () => {
  const lis = flight("AMS", "LIS"); // 07:20 + 2h55 in Amsterdam is 09:15 in Lisbon
  assert.deepEqual([lis.dep, lis.arr, lis.arrDay], ["07:20", "09:15", 0]);
  assert.equal(flight("AMS", "LHE", "BA").arrDay, 1);
});

test("the date price equals the cheapest flight sold that day, in every cabin", () => {
  for (const a of c.AIRPORTS) for (const cabin of ["Eco", "Prem", "Biz"]) {
    if (a.code === "KHI") continue;
    const list = c.flights("KHI", a.code, DATE, cabin);
    assert.equal(c.dateFare("KHI", a.code, DATE, cabin), Math.min(...list.map((f) => f.price)));
    assert.equal(c.fareTiers(list[0].ecoPrice, cabin)[0].price, list[0].price);
  }
});

test("suspended airlines are not sold, new active ones are", () => {
  const list = c.flights("AMS", "LIS", DATE, "Eco", [
    { id: "AIR-BA", status: "SUSPENDED" },
    { id: "AIR-TK", status: "ACTIVE", name: "Turkish", code: "TK", baseFare: 150 }
  ]);
  assert.ok(!list.some((f) => f.id === "BA"));
  assert.ok(list.some((f) => f.airline === "Turkish"));
});

test("seats match the fare", () => {
  assert.equal(c.seatAllowed("1A", "flex"), false);
  assert.equal(c.seatAllowed("1A", "business"), true);
  assert.equal(c.seatAllowed("12A", "business"), false);
  assert.equal(c.seatPrice("12A", "light"), 22);
  assert.equal(c.seatPrice("12A", "flex"), 0);
});

test("booked seat changes keep the fare rules", () => {
  assert.equal(c.changeSeat(book(), "1A").ok, false);
  assert.deepEqual(c.changeSeat(book(), "14A").seats, ["14A"]);
  const light = book({ fareKey: "light", seats: ["14A"], seatPaid: [6] });
  assert.equal(c.changeSeat(light, "12A").ok, false);
  assert.equal(c.changeSeat(light, "18A").ok, true);
});

test("price breakdown: tax per traveller, discount for Gold only", () => {
  const base = { tier: tier("light"), travellers: 2, seats: ["12A", "18A"] };
  assert.deepEqual(c.priceBreakdown({ ...base, memberTier: "MEMBER" }), { fare: 400, seatFee: 22, taxes: 62, discount: 0, total: 484 });
  assert.equal(c.priceBreakdown({ ...base, memberTier: "GOLD" }).total, 472);
});

test("trip status follows the scheduled times", () => {
  const t = book();
  const min = 60000;
  assert.equal(c.tripStatus(t, t.depAt - 3 * 86400000).key, "confirmed");
  assert.equal(c.tripStatus(t, t.depAt - 120 * min).key, "checkin");
  assert.equal(c.tripStatus(t, t.depAt - 10 * min).key, "boarding");
  assert.equal(c.tripStatus(t, (t.depAt + t.arrAt) / 2).progress, 0.5);
  assert.equal(c.tripStatus(t, t.arrAt).key, "landed");
});

test("the trip plan names one thing to do, at the right time", () => {
  const min = 60000;
  const t = book({ bagTag: "1234 5678", scanStep: 0, belt: 4, pnr: "AX-TEST", fromCity: "Amsterdam", toCity: "Lisbon" });
  const at = (trip, now) => c.tripPlan(trip, now);
  assert.equal(at(t, t.depAt - 5 * 1440 * min).next.early, true);
  assert.equal(at(t, t.depAt - 120 * min).next.title, "Hand in your bag");
  assert.equal(at({ ...t, scanStep: 1 }, t.depAt - 120 * min).next.view, "airport");
  assert.equal(at(t, t.depAt - 50 * min).next.view, "airport", "bag drop has closed");
  assert.equal(at(t, t.depAt - 10 * min).next.view, "pass");
  assert.equal(at(t, t.depAt + 5 * min).next.view, "track");
  assert.equal(at({ ...t, scanStep: 3 }, t.arrAt + 5 * min).next.view, "bags");
  const missed = at(t, t.arrAt + 5 * min);
  assert.equal(missed.next.view, "book", "a bag that was never handed in cannot be collected");
  assert.equal(missed.steps.find((s) => s.key === "drop").state, "missed");
  assert.equal(at(t, t.arrAt + 300 * min).next.view, "book");
  assert.ok(!at({ ...t, bagTag: null }, t.arrAt).steps.some((s) => s.view === "bags"));
  for (let m = -3000; m < 600; m += 7) assert.ok(at(t, t.depAt + m * min).steps.filter((s) => s.state === "now").length <= 1);
});
