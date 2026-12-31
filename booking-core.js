/**
 * AeroLink booking core: airports, dates, fares, flights, seats and trip status.
 * Pure functions only (no DOM, no storage), so they also run under `node --test`.
 * These show prices and options. backend/src/aerolink/BookingRules.java has the same rules and
 * decides what a booking really costs; change both together.
 */
(function initBookingCore(root) {
  "use strict";

  // AMS durations are published values; every other pair is estimated from distance.
  const AIRPORTS = [
    { code: "AMS", city: "Amsterdam", airport: "Schiphol", mins: 0, lat: 52.31, lon: 4.76, tz: "Europe/Amsterdam" },
    { code: "BCN", city: "Barcelona", airport: "El Prat", mins: 135, lat: 41.3, lon: 2.08, tz: "Europe/Madrid" },
    { code: "LIS", city: "Lisbon", airport: "Humberto Delgado", mins: 175, lat: 38.77, lon: -9.13, tz: "Europe/Lisbon" },
    { code: "CDG", city: "Paris", airport: "Charles de Gaulle", mins: 80, lat: 49.01, lon: 2.55, tz: "Europe/Paris" },
    { code: "FCO", city: "Rome", airport: "Fiumicino", mins: 150, lat: 41.8, lon: 12.25, tz: "Europe/Rome" },
    { code: "JFK", city: "New York", airport: "John F. Kennedy", mins: 475, lat: 40.64, lon: -73.78, tz: "America/New_York" },
    { code: "CPH", city: "Copenhagen", airport: "Kastrup", mins: 85, lat: 55.62, lon: 12.65, tz: "Europe/Copenhagen" },
    { code: "IST", city: "Istanbul", airport: "Istanbul Airport", mins: 205, lat: 41.26, lon: 28.74, tz: "Europe/Istanbul" },
    { code: "MAD", city: "Madrid", airport: "Barajas", mins: 160, lat: 40.47, lon: -3.56, tz: "Europe/Madrid" },
    { code: "DUB", city: "Dublin", airport: "Dublin Airport", mins: 100, lat: 53.42, lon: -6.27, tz: "Europe/Dublin" },
    { code: "DXB", city: "Dubai", airport: "Dubai International", mins: 390, lat: 25.25, lon: 55.36, tz: "Asia/Dubai" },
    { code: "DOH", city: "Doha", airport: "Hamad International", mins: 380, lat: 25.27, lon: 51.61, tz: "Asia/Qatar" },
    { code: "LHR", city: "London", airport: "Heathrow", mins: 75, lat: 51.47, lon: -0.45, tz: "Europe/London" },
    { code: "KHI", city: "Karachi", airport: "Jinnah International", mins: 455, lat: 24.91, lon: 67.16, tz: "Asia/Karachi" },
    { code: "LHE", city: "Lahore", airport: "Allama Iqbal International", mins: 440, lat: 31.52, lon: 74.4, tz: "Asia/Karachi" },
    { code: "ISB", city: "Islamabad", airport: "Islamabad International", mins: 435, lat: 33.55, lon: 72.83, tz: "Asia/Karachi" }
  ];

  const airport = (code) => AIRPORTS.find((a) => a.code === code) || AIRPORTS[0];

  // ---------- Dates (ISO "YYYY-MM-DD" strings, no time zone surprises) ----------
  const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const pad = (n) => String(n).padStart(2, "0");
  const utc = (iso) => new Date(`${iso}T00:00:00Z`);
  const isoOf = (d) => d.toISOString().slice(0, 10);

  function todayIso(now = new Date()) {
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  }
  function addDays(iso, n) {
    const d = utc(iso);
    d.setUTCDate(d.getUTCDate() + n);
    return isoOf(d);
  }
  function addMonths(ym, n) {
    const [y, m] = ym.split("-").map(Number);
    return isoOf(new Date(Date.UTC(y, m - 1 + n, 1))).slice(0, 7);
  }
  function monthDays(ym) {
    const [y, m] = ym.split("-").map(Number);
    const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return Array.from({ length: count }, (_, i) => `${ym}-${pad(i + 1)}`);
  }
  // Empty cells before the 1st in a Monday-first calendar.
  const leadingBlanks = (ym) => (utc(`${ym}-01`).getUTCDay() + 6) % 7;
  function monthLabel(ym) {
    const [y, m] = ym.split("-").map(Number);
    return `${MONTHS[m - 1]} ${y}`;
  }
  function formatDate(iso, withYear) {
    const d = utc(iso);
    return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()].slice(0, 3)}${withYear ? ` ${d.getUTCFullYear()}` : ""}`;
  }

  // Building a formatter is slow, so each time zone keeps one.
  const formatters = new Map();
  function formatterFor(tz) {
    if (!formatters.has(tz)) {
      formatters.set(tz, new Intl.DateTimeFormat("en-GB", {
        timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
      }));
    }
    return formatters.get(tz);
  }

  // Wall-clock parts of an instant at an airport.
  function localParts(ms, tz) {
    const p = {};
    formatterFor(tz).formatToParts(new Date(ms)).forEach((x) => { p[x.type] = x.value; });
    return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
  }
  function zonedToMs(iso, time, tz) {
    const target = Date.parse(`${iso}T${time}:00Z`);
    let guess = target;
    for (let i = 0; i < 2; i++) {
      const l = localParts(guess, tz);
      guess += target - Date.parse(`${l.date}T${l.time}:00Z`);
    }
    return guess;
  }

  // ---------- Routes and fares ----------
  function hash(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    return h >>> 0;
  }
  function distanceKm(from, to) {
    const a = airport(from);
    const b = airport(to);
    const r = Math.PI / 180;
    const s =
      Math.sin(((b.lat - a.lat) * r) / 2) ** 2 +
      Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
    return Math.round(12742 * Math.asin(Math.sqrt(s)));
  }
  function routeMins(from, to) {
    if (from === "AMS") return airport(to).mins;
    if (to === "AMS") return airport(from).mins;
    return Math.round((40 + distanceKm(from, to) / 13.3) / 5) * 5;
  }
  const formatMins = (m) => `${Math.floor(m / 60)}h ${pad(m % 60)}m`;
  const durationLabel = (from, to) => formatMins(routeMins(from, to));

  // Stable "price of the day": same route and date always give the same fare.
  function dayFare(from, to, iso) {
    const base = 75 + distanceKm(from, to) * 0.065;
    const swing = 0.86 + (hash(`${from}${to}${iso}`) % 32) / 100;
    const weekend = [0, 5, 6].includes(utc(iso).getUTCDay()) ? 1.1 : 1;
    return base * swing * weekend;
  }

  const SCHEDULE = [
    { id: "KL", airlineId: "AIR-KL", airline: "KLM · AeroLink", image: "images/airlines/klm-jet.jpg", aircraft: "Boeing 737-800", dep: "07:20", factor: 1, score: 1 },
    { id: "EK", airlineId: "AIR-EK", airline: "Emirates", image: "images/airlines/emirates-a380.jpg", aircraft: "Airbus A380-800", dep: "10:05", factor: 1.19, score: 2 },
    { id: "QR", airlineId: "AIR-QR", airline: "Qatar Airways", image: "images/airlines/qatar-a350.jpg", aircraft: "Airbus A350-1000", dep: "13:40", factor: 0.87, score: 5, stop: true },
    { id: "LH", airlineId: "AIR-LH", airline: "Lufthansa", image: "images/airlines/lufthansa-jet.jpg", aircraft: "Airbus A321-200", dep: "15:30", factor: 1.08, score: 3 },
    { id: "PK", airlineId: "AIR-PK", airline: "Pakistan International Airlines", image: "images/airlines/pia-777.jpg", aircraft: "Boeing 777-200ER", dep: "17:15", factor: 1.32, score: 6 },
    { id: "BA", airlineId: "AIR-BA", airline: "British Airways", image: "images/airlines/ba-747.jpg", aircraft: "Boeing 747-400", dep: "21:50", factor: 0.8, score: 4 }
  ];

  const CABIN_SUPPLEMENT = { Eco: 0, Prem: 120, Biz: 364 };

  /** airlines: list from the admin airline manager; suspended airlines are not sold. */
  function flights(from, to, iso, cabin = "Eco", airlines = []) {
    if (from === to) return [];
    const base = dayFare(from, to, iso);
    const extra = CABIN_SUPPLEMENT[cabin] || 0;
    const via = ["CDG", "FCO", "IST"].find((c) => c !== from && c !== to);
    const routeNo = 100 + (hash(from + to) % 140) * 6;
    const known = new Map(airlines.map((a) => [a.id, a]));
    const custom = airlines
      .filter((a) => a && a.status === "ACTIVE" && !SCHEDULE.some((s) => s.airlineId === a.id))
      .map((a, i) => ({
        id: a.id, airline: a.name, image: a.imageSrc, aircraft: a.aircraft, dep: `${pad(8 + (i % 12))}:35`,
        factor: Number(a.baseFare || 150) / 150, score: 2.5 + i * 0.1, flightNo: a.flightNo || `${a.code} ${300 + i}`
      }));

    const list = SCHEDULE
      .filter((s) => !known.has(s.airlineId) || known.get(s.airlineId).status === "ACTIVE")
      .map((s) => ({ ...s, flightNo: `AX ${routeNo + SCHEDULE.indexOf(s)}` }))
      .concat(custom)
      .map((s) => {
        const mins = routeMins(from, to) + (s.stop ? 120 : 0);
        const depAt = zonedToMs(iso, s.dep, airport(from).tz);
        const arrAt = depAt + mins * 60000;
        const arr = localParts(arrAt, airport(to).tz);
        return {
          id: s.id, flightNo: s.flightNo, airline: s.airline, imageSrc: s.image, aircraft: s.aircraft,
          dep: s.dep, arr: arr.time, arrDay: Math.round((utc(arr.date) - utc(iso)) / 86400000),
          depAt, arrAt, durationMins: mins, duration: formatMins(mins),
          nonstop: !s.stop, stops: s.stop ? `1 stop · ${via}` : "Nonstop",
          ecoPrice: Math.max(49, Math.round(base * s.factor)), price: Math.max(49, Math.round(base * s.factor)) + extra,
          score: s.score
        };
      });
    const cheapest = Math.min(...list.map((f) => f.price));
    return list.map((f) => ({ ...f, badge: f.price === cheapest ? "Lowest fare" : f.score === 1 ? "Best value" : "" }));
  }

  // Lowest price on a day, computed from factors only so a whole month stays cheap to draw.
  function dateFare(from, to, iso, cabin = "Eco", airlines = []) {
    const known = new Map(airlines.map((a) => [a.id, a]));
    const factors = SCHEDULE
      .filter((s) => !known.has(s.airlineId) || known.get(s.airlineId).status === "ACTIVE")
      .map((s) => s.factor)
      .concat(
        airlines
          .filter((a) => a && a.status === "ACTIVE" && !SCHEDULE.some((s) => s.airlineId === a.id))
          .map((a) => Number(a.baseFare || 150) / 150)
      );
    const lowest = factors.length ? Math.min(...factors) : 1;
    return Math.max(49, Math.round(dayFare(from, to, iso) * lowest)) + (CABIN_SUPPLEMENT[cabin] || 0);
  }

  function fareTiers(ecoPrice, cabin = "Eco") {
    const tiers = [
      { key: "light", name: "Light", add: 0, points: 1240, refundable: false, bags: 0, bagText: "Cabin bag only", perks: [["luggage", "Cabin bag only"], ["airline_seat_recline_normal", "Seats from €0 to €22"], ["autorenew", "No changes"]] },
      { key: "flex", name: "Flex", add: 46, points: 1860, refundable: false, bags: 1, bagText: "1 × 23kg", perks: [["luggage", "1 checked bag 23kg"], ["airline_seat_recline_normal", "Free economy seat choice"], ["autorenew", "Free changes"]] },
      { key: "comfort", name: "Comfort+", add: 120, points: 2480, refundable: true, bags: 2, bagText: "2 × 23kg", perks: [["luggage", "2 checked bags 23kg"], ["airline_seat_legroom_extra", "Extra legroom included"], ["autorenew", "Free changes"]] },
      { key: "business", name: "Business", add: 364, points: 3720, refundable: true, bags: 2, bagText: "2 × 32kg", perks: [["luggage", "2 bags 32kg"], ["airline_seat_flat", "Business cabin, 2-2"], ["autorenew", "Free changes"]] }
    ].map((t) => ({ ...t, price: ecoPrice + t.add }));
    if (cabin === "Biz") return tiers.slice(3);
    if (cabin === "Prem") return tiers.slice(2);
    return tiers;
  }

  // ---------- Seats ----------
  const seatRow = (seat) => parseInt(seat, 10);
  const isBusinessSeat = (seat) => seatRow(seat) <= 2;
  /** Business seats only with a Business fare, economy seats only with the others. */
  const seatAllowed = (seat, fareKey) => isBusinessSeat(seat) === (fareKey === "business");
  function seatPrice(seat, fareKey) {
    if (fareKey !== "light") return 0;
    const row = seatRow(seat);
    if (row <= 8) return 14;
    if (row === 11 || row === 12) return 22;
    if (row <= 17) return 6;
    return 0;
  }

  function priceBreakdown({ tier, travellers, seats, memberTier }) {
    const fare = tier.price * travellers;
    const seatFee = seats.reduce((sum, s) => sum + seatPrice(s, tier.key), 0);
    const taxes = 31 * travellers;
    const discount = memberTier === "GOLD" || memberTier === "PLATINUM" ? 12 : 0;
    return { fare, seatFee, taxes, discount, total: fare + seatFee + taxes - discount };
  }

  // ---------- Trips ----------
  function gateFor(from, flightNo, iso) {
    const h = hash(`${flightNo}${iso}`);
    return from === "AMS" ? `D${16 + (h % 8) * 2}` : `${"ABC"[h % 3]}${1 + (h % 38)}`;
  }

  const beltFor = (flightNo, to) => 1 + (hash(flightNo + to) % 12);

  /** Where a trip is right now, from its scheduled times. progress is 0..1 of the flight. */
  function tripStatus(trip, now = Date.now()) {
    const boardAt = trip.depAt - 40 * 60000;
    const progress = Math.min(1, Math.max(0, (now - trip.depAt) / (trip.arrAt - trip.depAt)));
    if (now >= trip.arrAt) return { key: "landed", label: "Landed", progress: 1 };
    if (now >= trip.depAt) return { key: "air", label: "In the air", progress };
    if (now >= boardAt) return { key: "boarding", label: "Boarding", progress };
    if (trip.depAt - now <= 86400000) return { key: "checkin", label: "Check-in open", progress };
    return { key: "confirmed", label: "Confirmed", progress };
  }

  /**
   * The trip as a checklist, and the one thing to do now with the reason for it.
   * Times are the departure airport's local times, except landing.
   */
  function tripPlan(trip, now = Date.now()) {
    const MIN = 60000;
    const from = airport(trip.fromCode);
    const status = tripStatus(trip, now).key;
    const hasBag = Boolean(trip.bagTag);
    const scan = trip.scanStep || 0;
    const bagGiven = scan > 0;
    const lead = (trip.arrAt - trip.depAt) / MIN >= 300 ? 180 : 120;
    const boardAt = trip.depAt - 40 * MIN;
    const bagDropEnds = trip.depAt - 60 * MIN;
    const bagMissed = hasBag && !bagGiven && now >= bagDropEnds;
    const clock = (ms) => localParts(ms, from.tz).time;
    const day = (ms) => `${clock(ms)} on ${formatDate(localParts(ms, from.tz).date)}`;
    const lands = `${trip.arrTime}${trip.arrDay ? ` (+${trip.arrDay} day)` : ""}`;

    const steps = [
      { key: "ticket", view: "ticket", done: true, title: "Ticket booked", text: `Booking ${trip.pnr}` },
      { key: "seat", view: "seats", done: true, title: `Seat ${trip.seats.join(", ")} chosen`, text: status === "air" || status === "landed" ? "" : "You can change it until departure" },
      hasBag && { key: "drop", view: "bags", done: bagGiven, missed: bagMissed, title: bagGiven ? "Bag handed in" : bagMissed ? "Bag not handed in" : "Hand in your bag", text: bagGiven ? "The airline has it" : bagMissed ? `Bag drop closed at ${clock(bagDropEnds)}` : `At the bag counter in ${trip.fromCity}, before ${clock(bagDropEnds)}` },
      { key: "gate", view: "airport", done: now >= boardAt, title: `Go to gate ${trip.gate}`, text: "Through security, then follow the signs" },
      { key: "board", view: "pass", done: now >= trip.depAt, title: "Board the plane", text: `Show your boarding pass at the gate from ${trip.boardingTime}` },
      { key: "fly", view: "track", done: status === "landed", title: `Fly to ${trip.toCity}`, text: `Leaves ${trip.depTime}, lands ${lands}` },
      hasBag && !bagMissed && { key: "collect", view: "bags", done: now >= trip.arrAt + 120 * MIN, title: "Collect your bag", text: `Belt ${trip.belt} in ${trip.toCity} arrivals` }
    ].filter(Boolean);
    const current = steps.find((s) => !s.done && !s.missed);

    let next;
    if (status === "landed") {
      next = bagGiven && now < trip.arrAt + 120 * MIN
        ? { title: `Collect your bag at belt ${trip.belt}`, text: `Follow the baggage signs in ${trip.toCity} arrivals. Your tag number is ${trip.bagTag}.`, view: "bags", action: "Where is my bag?" }
        : { title: `You have arrived in ${trip.toCity}`, text: "This trip is finished.", view: "book", action: "Book another flight" };
    } else if (status === "air") {
      next = { title: `You are on your way to ${trip.toCity}`, text: `You land at ${lands}, in about ${countdown(trip.arrAt - now)}. Nothing to do until then.`, view: "track", action: "See the flight" };
    } else if (status === "boarding") {
      next = { title: `Board now at gate ${trip.gate}`, text: `Show your boarding pass at the gate. The plane leaves at ${trip.depTime}.`, view: "pass", action: "Open boarding pass" };
    } else if (now < trip.depAt - (lead + 60) * MIN) {
      next = { early: true, title: "Nothing to do yet", text: `Be at ${trip.fromCity} airport by ${day(trip.depAt - lead * MIN)}. That leaves time for ${hasBag && !bagGiven ? "handing in your bag and " : ""}security.`, view: "airport", action: "See the way to your gate" };
    } else if (hasBag && !bagGiven && now < bagDropEnds) {
      next = { title: "Hand in your bag", text: `Take it to the bag counter in ${trip.fromCity} before ${clock(bagDropEnds)}. After that it cannot travel with you.`, view: "bags", action: "See bag details" };
    } else {
      next = { title: `Go to gate ${trip.gate}`, text: `Go through security first. Boarding starts at ${trip.boardingTime}.`, view: "airport", action: "Show me the way" };
    }
    return { next, steps: steps.map((s) => ({ ...s, state: s.done ? "done" : s.missed ? "missed" : s === current && !next.early ? "now" : "later" })) };
  }

  function countdown(ms) {
    const mins = Math.max(0, Math.round(ms / 60000));
    if (mins < 60) return `${mins} min`;
    if (mins < 2880) return `${Math.floor(mins / 60)}h ${pad(mins % 60)}m`;
    return `${Math.floor(mins / 1440)} days`;
  }

  /** Swap one seat on a booked trip. Light fares cannot move to a dearer seat. */
  function changeSeat(trip, seat) {
    if (trip.seats.includes(seat)) return { ok: false, reason: "That is already your seat." };
    if (!seatAllowed(seat, trip.fareKey)) {
      return { ok: false, reason: isBusinessSeat(seat) ? "Business seats need a Business fare." : "Your Business fare covers rows 1 and 2." };
    }
    if (trip.fareKey === "light" && seatPrice(seat, "light") > trip.seatPaid[0]) {
      return { ok: false, reason: "Light fares can only move to a seat of the same price or lower." };
    }
    return { ok: true, seats: [...trip.seats.slice(1), seat], seatPaid: [...trip.seatPaid.slice(1), trip.seatPaid[0]] };
  }

  const api = {
    AIRPORTS, airport, todayIso, addDays, addMonths, monthDays, leadingBlanks, monthLabel, formatDate, localParts, zonedToMs,
    distanceKm, routeMins, formatMins, durationLabel, flights, dateFare, fareTiers, seatAllowed, seatPrice, isBusinessSeat,
    priceBreakdown, gateFor, beltFor, tripStatus, tripPlan, countdown, changeSeat
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.aerolinkCore = api;
})(typeof window !== "undefined" ? window : globalThis);
