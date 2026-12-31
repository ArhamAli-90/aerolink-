// Checks that the browser's price rules and the server's price rules agree.
// Run after building the backend: node --test backend/test/rules-parity.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const core = require("../../booking-core.js");
const { java } = require("./java.js");

test("browser and server agree on every flight", () => {
  const out = path.join(__dirname, "..", "out");
  const lines = execFileSync(java(), ["-Dstdout.encoding=UTF-8", "-cp", out, "aerolink.BookingRules", core.todayIso()], { encoding: "utf8", maxBuffer: 1 << 28 }).trim().split(/\r?\n/);
  assert.ok(lines.length > 50000);
  const airlines = [{ id: "AIR-TK-1", status: "ACTIVE", name: "Test", aircraft: "B787", baseFare: 165, flightNo: "TK 1952" }];
  const cache = new Map();
  for (const line of lines) {
    const p = line.split("|");
    const key = p.slice(0, 3).join("|");
    if (!cache.has(key)) cache.set(key, core.flights(p[0], p[1], p[2], "Eco", airlines));
    const f = cache.get(key).find((x) => x.id === p[3]);
    const trip = core.gateFor(p[0], f.flightNo, p[2]);
    const mine = [p[0], p[1], p[2], f.id, f.flightNo, f.dep, f.arr, f.arrDay, f.depAt, f.arrAt, f.ecoPrice, trip, core.beltFor(f.flightNo, p[1]),
      core.localParts(f.depAt - 40 * 60000, core.airport(p[0]).tz).time].join("|");
    assert.equal(mine, line);
  }
});
