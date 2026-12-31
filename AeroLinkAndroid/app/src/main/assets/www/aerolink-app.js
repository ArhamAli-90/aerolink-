/**
 * AEROLINK Full Passenger & Booking Interactive Application Engine
 * Powers Splash sync, Trips Home, Multi-Step Flight Booking (Destinations, Date/Fare Bar Chart,
 * Flight Results, Fare Tiers, Interactive A320neo Seat Map, Review & Pay, Ticket Confirmation),
 * 3D Flippable Boarding Pass, Live Flight Radar, BagTrack Scan Simulator,
 * Airport Wayfinding, and Gold Loyalty Profile.
 */
(function initAerolinkApp() {
  "use strict";

  // Rules for fares, flights, seats and trip status live in booking-core.js.
  const core = window.aerolinkCore;
  const DESTINATIONS = core.AIRPORTS;
  const TODAY = core.todayIso();
  const MIN_DATE = core.addDays(TODAY, 1);
  const MAX_DATE = core.addDays(TODAY, 330);
  const DEFAULT_DATE = core.addDays(TODAY, 14);

  // The search in progress. Resets on refresh and on sign-out.
  const SEARCH_DEFAULTS = {
    fromCode: "AMS",
    toCode: "BCN",
    pickerTarget: "to",
    selectedDate: DEFAULT_DATE,
    calMonth: DEFAULT_DATE.slice(0, 7),
    travellers: 1,
    cabin: "Eco",
    sortBy: "best",
    nonstopOnly: false,
    selectedFlight: null,
    selectedFareKey: "flex",
    selectedSeats: []
  };
  const APP_STATE = { ...SEARCH_DEFAULTS };

  // ================= SAVED TRAVELLER DATA (KEPT ON THE SERVER) =================
  function getAccount() {
    return typeof window.aerolinkGetCurrentAccount === "function" ? window.aerolinkGetCurrentAccount() : null;
  }

  const NO_DATA = { trips: [], activeTripId: "", walletBalance: 0, seatPref: "Window", mealPref: "Standard", bags: [] };
  const traveller = () => window.aerolinkGetTraveller?.() || NO_DATA;
  const save = (path, body) => window.aerolinkSave(path, body);
  const tripPath = (trip, action) => `/api/trips/${encodeURIComponent(trip.id)}/${action}`;

  function sortedTrips() {
    const now = Date.now();
    return traveller().trips.slice().sort((a, b) => {
      const pastA = a.arrAt <= now;
      const pastB = b.arrAt <= now;
      return pastA !== pastB ? (pastA ? 1 : -1) : pastA ? b.depAt - a.depAt : a.depAt - b.depAt;
    });
  }

  // The trip every "my flight" screen shows: the one last opened, else the next to depart.
  function activeTrip() {
    const trips = sortedTrips();
    return trips.find((t) => t.id === traveller().activeTripId) || trips[0] || null;
  }

  function setText(id, value) {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
  }

  const seatList = (trip) => trip.seats.join(", ");
  const arrivalLabel = (time, day) => `${time}${day ? ` +${day}` : ""}`;
  const passengerName = () => getAccount()?.fullName || "Passenger";

  // Seats already sold, per flight and date. Loaded from the server when a seat map opens.
  const soldSeats = new Map();
  const seatKey = (flightNo, date) => `${flightNo}|${date}`;

  async function loadSeats(flightNo, date) {
    try {
      const { seats } = await window.aerolinkApi.post("/api/seats", { flightNo, date });
      soldSeats.set(seatKey(flightNo, date), new Set(seats));
      return true;
    } catch (error) {
      if (error.status !== 401) showToast(error.message);
      return false;
    }
  }

  function takenSeats(flightNo, date, exceptSeats = []) {
    const taken = new Set(soldSeats.get(seatKey(flightNo, date)));
    exceptSeats.forEach((seat) => taken.delete(seat));
    return taken;
  }

  function getAirlineList() {
    return typeof window.aerolinkGetAirlines === "function" ? window.aerolinkGetAirlines() : [];
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  const getAirport = core.airport;

  function selectDate(iso) {
    APP_STATE.selectedDate = iso < MIN_DATE ? MIN_DATE : iso > MAX_DATE ? MAX_DATE : iso;
    APP_STATE.calMonth = APP_STATE.selectedDate.slice(0, 7);
  }

  function getDateFare(iso, airlines = getAirlineList()) {
    return core.dateFare(APP_STATE.fromCode, APP_STATE.toCode, iso, APP_STATE.cabin, airlines);
  }

  // ================= MODAL & TOAST SYSTEM =================
  const modalBackdrop = document.getElementById("aero-modal-backdrop");
  const modalTitle = document.getElementById("aero-modal-title");
  const modalBody = document.getElementById("aero-modal-body");
  const modalClose = document.getElementById("aero-modal-close");
  const toastEl = document.getElementById("aero-toast");
  const toastText = document.getElementById("aero-toast-text");
  let toastTimer = null;

  function openModal(title, htmlContent) {
    if (!modalBackdrop || !modalTitle || !modalBody) return;
    modalTitle.textContent = title;
    modalBody.innerHTML = htmlContent;
    modalBackdrop.classList.remove("hidden");
    modalBackdrop.classList.add("flex");
  }

  function closeModal() {
    if (!modalBackdrop) return;
    modalBackdrop.classList.add("hidden");
    modalBackdrop.classList.remove("flex");
  }

  function showToast(message) {
    if (!toastEl || !toastText) return;
    toastText.textContent = message;
    toastEl.classList.remove("hidden");
    toastEl.classList.add("flex");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.add("hidden");
      toastEl.classList.remove("flex");
    }, 3200);
  }

  modalClose?.addEventListener("click", closeModal);
  modalBackdrop?.addEventListener("click", (e) => {
    if (e.target === modalBackdrop) closeModal();
  });

  window.aerolinkOpenModal = openModal;
  window.aerolinkCloseModal = closeModal;
  window.aerolinkToast = showToast;

  // Notifications Drawer Modal
  // Alerts come from the traveller's own trips.
  function getNotifications() {
    const now = Date.now();
    return sortedTrips()
      .filter((t) => t.arrAt > now)
      .slice(0, 6)
      .map((t) => {
        const status = core.tripStatus(t, now);
        return {
          title: `${t.fromCity} to ${t.toCity}: ${status.label}`,
          detail: `${t.flightNo} departs ${core.formatDate(t.date)} at ${t.depTime}. Gate ${t.gate} boards at ${t.boardingTime}.`,
          time: status.key === "air" ? "Now" : `in ${core.countdown(t.depAt - now)}`,
          urgent: status.key !== "confirmed"
        };
      });
  }

  function renderNotifBadges() {
    const count = getNotifications().filter((n) => n.urgent).length;
    ["header-notif-count", "trips-notif-badge"].forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.textContent = String(count);
      el.style.display = count ? "" : "none";
    });
  }

  function openNotificationsModal() {
    const list = getNotifications();
    if (!list.length) {
      openModal("Alerts", `<p class="text-sm text-text-secondary">Nothing yet. Alerts about your flights appear here after you book.</p>`);
      return;
    }
    const html = `
      <div class="space-y-3">
        ${list
          .map(
            (n) => `
          <div class="p-3.5 rounded-2xl bg-surface-container-lowest border border-border-hairline">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-bold text-text-primary">${escapeHtml(n.title)}</span>
              <span class="font-telemetry-mono text-[10px] text-text-secondary">${escapeHtml(n.time)}</span>
            </div>
            <p class="text-xs text-text-secondary mt-1">${escapeHtml(n.detail)}</p>
          </div>`
          )
          .join("")}
      </div>`;
    openModal("Alerts", html);
  }

  document.getElementById("header-notif-btn")?.addEventListener("click", openNotificationsModal);
  document.getElementById("trips-notif-btn")?.addEventListener("click", openNotificationsModal);

  function describeSeatPosition(seatCode) {
    const clean = String(seatCode || "").trim().toUpperCase();
    const match = clean.match(/^(\d+)([A-F])$/);
    if (!match) return `Seat ${clean}`;
    const row = Number(match[1]);
    const col = match[2];
    const kind =
      col === "A" || col === "F"
        ? "Window"
        : row <= 2 || col === "C" || col === "D"
        ? "Aisle"
        : "Middle";
    const cabinLabel = row <= 2 ? "Business" : row === 11 || row === 12 ? "Extra Legroom" : "Economy";
    return `Row ${row} · Seat ${col} (${kind} · ${cabinLabel})`;
  }

  // ================= YOUR TRIP PLAN =================
  const icon = (name) => `<span class="material-symbols-outlined" aria-hidden="true">${name}</span>`;

  function renderTripPlan() {
    const box = document.getElementById("trip-plan");
    if (!box) return;
    const p = activeTrip();
    if (!p) {
      box.innerHTML = `
        <section class="app-card ui-card plan-empty">
          <h3>You have no trips yet</h3>
          <p>Book a flight and this page becomes your trip plan. It tells you what to do, when, and why.</p>
          <ol>
            <li><b>1</b><span><strong>Book</strong>Choose a route, a fare and a seat.</span></li>
            <li><b>2</b><span><strong>Follow the plan</strong>One step at a time, from bag drop to your gate.</span></li>
            <li><b>3</b><span><strong>Fly</strong>Your boarding pass and bag are here too.</span></li>
          </ol>
          <button class="site-btn site-btn-primary" data-nav-view="book" type="button">Book a flight</button>
        </section>`;
      return;
    }
    const { next, steps } = core.tripPlan(p);
    const now = Date.now();
    const when = p.depAt > now ? `Leaves in ${core.countdown(p.depAt - now)}` : core.tripStatus(p, now).label;
    const stepLabel = { done: "Done", now: "Do this now", later: "", missed: "Closed" };
    box.innerHTML = `
      <section class="app-card plan-card">
        <header class="plan-route">
          <div>
            <h3>${escapeHtml(p.fromCity)} to ${escapeHtml(p.toCity)}</h3>
            <p>${escapeHtml(core.formatDate(p.date))} at ${escapeHtml(p.depTime)}, ${escapeHtml(p.airline)} ${escapeHtml(p.flightNo)}</p>
          </div>
          <span>${escapeHtml(when)}</span>
        </header>
        <div class="plan-next">
          <small>${next.early ? "Next" : "What to do now"}</small>
          <strong>${escapeHtml(next.title)}</strong>
          <p>${escapeHtml(next.text)}</p>
          <button class="site-btn site-btn-light" data-nav-view="${escapeHtml(next.view)}" type="button">${escapeHtml(next.action)}</button>
        </div>
        <h4>Your trip, step by step</h4>
        <ol class="plan-steps">
          ${steps
            .map(
              (s, i) => `
            <li class="is-${s.state}">
              <button data-journey-action="${escapeHtml(s.view)}" type="button">
                <span class="plan-mark">${s.state === "done" ? icon("check") : i + 1}</span>
                <span class="plan-text"><strong>${escapeHtml(s.title)}</strong><small>${escapeHtml(s.text)}</small></span>
                <span class="plan-state">${stepLabel[s.state]}</span>
                ${icon("chevron_right")}
              </button>
            </li>`
            )
            .join("")}
        </ol>
      </section>`;
  }

  // Shown above every screen of a booked trip, so it is clear which trip it is and what else there is.
  const TRIP_TABS = [["seats", "Seat"], ["bags", "Bag"], ["airport", "Gate"], ["pass", "Boarding pass"], ["track", "Flight"]];

  function renderTripBar(view) {
    const bar = document.getElementById("trip-bar");
    if (!bar) return;
    const p = activeTrip();
    const show = Boolean(p) && TRIP_TABS.some(([key]) => key === view);
    bar.classList.toggle("hidden", !show);
    if (!show) return;
    bar.innerHTML = `
      <div class="trip-bar-top">
        <button data-nav-view="trips" type="button">${icon("arrow_back")}Trip plan</button>
        <p><strong>${escapeHtml(p.fromCity)} to ${escapeHtml(p.toCity)}</strong> <span>${escapeHtml(core.formatDate(p.date))} at ${escapeHtml(p.depTime)}</span></p>
      </div>
      <nav aria-label="This trip">
        ${TRIP_TABS.map(([key, label]) => `<button ${key === view ? 'aria-current="page"' : ""} data-nav-view="${key}" type="button">${label}</button>`).join("")}
      </nav>`;
    bar.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest", inline: "center" });
  }

  function openTicket() {
    const p = activeTrip();
    if (!p) return;
    const rows = [
      ["Booking number", p.pnr],
      ["Flight", `${p.airline} ${p.flightNo}, ${p.aircraft}`],
      ["Departure", `${core.formatDate(p.date, true)} at ${p.depTime}, ${p.fromCity}`],
      ["Arrival", `${arrivalLabel(p.arrTime, p.arrDay)}, ${p.toCity}`],
      [p.seats.length > 1 ? "Seats" : "Seat", seatList(p)],
      ["Bags", p.bagTag ? `Cabin bag and ${p.bagText}` : "Cabin bag only"],
      ["Fare", p.fare],
      ["Paid", `€${p.paid}`]
    ];
    openModal("Your ticket", `<dl class="ticket-rows">${rows.map(([k, v]) => `<div><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd></div>`).join("")}</dl>`);
  }

  function renderSmartSearchResults(rawQuery) {
    const resBox = document.getElementById("trips-smart-search-results");
    if (!resBox) return;
    const q = String(rawQuery || "").trim();
    if (!q) {
      resBox.classList.add("hidden");
      resBox.innerHTML = "";
      return;
    }

    const matches = typeof window.aerolinkFuzzySearch === "function" ? window.aerolinkFuzzySearch(q, "ALL", 10).filter((m) => m.category !== "BAGGAGE").slice(0, 6) : [];
    resBox.classList.remove("hidden");

    if (!matches.length) {
      resBox.innerHTML = `<div class="p-3.5 text-xs text-text-secondary">Nothing found for "${escapeHtml(q)}". Try a city, an airline, "seat" or "bag".</div>`;
      return;
    }

    const top = matches[0];
    const correctedBanner =
      !top.exact && top.didYouMean
        ? `<div class="px-3.5 py-2 bg-primary/10 border-b border-border-hairline text-[11px] text-primary font-semibold flex items-center gap-1.5">
             <span class="material-symbols-outlined text-sm">auto_fix_high</span>
             <span>Did you mean <strong>${escapeHtml(top.didYouMean)}</strong>?</span>
           </div>`
        : "";

    resBox.innerHTML =
      correctedBanner +
      matches
        .map(
          (m) => `
        <button type="button" data-smart-view="${escapeHtml(m.actionView)}" data-smart-payload="${escapeHtml(m.actionPayload)}" data-smart-cat="${escapeHtml(m.category)}" class="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-surface-container-low text-left border-b border-border-hairline last:border-b-0 transition-colors">
          <div class="min-w-0">
            <div class="flex items-center gap-2">
              <span class="text-xs font-bold text-text-primary truncate">${escapeHtml(m.title)}</span>
            </div>
            <div class="text-[11px] text-text-secondary truncate mt-0.5">${escapeHtml(m.subtitle)}</div>
          </div>
        </button>`
        )
        .join("");
  }

  document.getElementById("trips-smart-search-input")?.addEventListener("input", (e) => {
    renderSmartSearchResults(e.target.value);
  });

  document.getElementById("trips-smart-search-results")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-smart-view]");
    if (!btn) return;
    const view = btn.getAttribute("data-smart-view");
    const payload = btn.getAttribute("data-smart-payload") || "";
    const cat = btn.getAttribute("data-smart-cat") || "";
    const inputEl = document.getElementById("trips-smart-search-input");
    if (inputEl) inputEl.value = "";
    renderSmartSearchResults("");

    if (cat === "DESTINATION" && payload) {
      if (payload === APP_STATE.fromCode) {
        APP_STATE.fromCode = APP_STATE.toCode;
      }
      APP_STATE.toCode = payload;
      showBookStep("search");
      if (typeof window.aerolinkSwitchView === "function") window.aerolinkSwitchView("book");
      showToast(`Destination set to ${payload}`);
      return;
    }
    if (view === "seat-map" || view === "seats") {
      if (typeof window.aerolinkSwitchView === "function") window.aerolinkSwitchView("seats");
      return;
    }
    if (view && typeof window.aerolinkSwitchView === "function") {
      window.aerolinkSwitchView(view);
    }
  });

  document.addEventListener("click", (e) => {
    const jBtn = e.target.closest("[data-journey-action]");
    if (!jBtn) return;
    const action = jBtn.getAttribute("data-journey-action");
    if (action === "ticket") openTicket();
    else window.aerolinkSwitchView(action);
  });

  // ================= VIEW 1 (SCREEN 4): TRIPS HOME =================
  function renderTripsHome() {
    const acc = typeof window.aerolinkGetCurrentAccount === "function" ? window.aerolinkGetCurrentAccount() : null;
    const firstName = passengerName().split(/\s+/)[0];
    const points = Number(acc?.points) || 0;
    const { pct, nextLabel } = tierProgress(acc);

    const greetingEl = document.getElementById("trips-greeting");
    if (greetingEl) {
      const hour = new Date().getHours();
      greetingEl.textContent = `${hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening"}, ${firstName}`;
    }
    setText("trips-date-label", core.formatDate(core.todayIso(), true));
    renderNotifBadges();
    renderTripPlan();

    const now = Date.now();
    const shown = activeTrip();
    const trips = sortedTrips().filter((t) => t !== shown);
    const upcomingList = document.getElementById("trips-upcoming-list");
    const other = document.getElementById("trips-other");
    if (other) other.style.display = trips.length ? "" : "none";
    setText("trips-upcoming-count", trips.length ? "Tap one to see its plan" : "");

    if (upcomingList) {
      upcomingList.innerHTML = trips
        .map(
          (trip) => `
        <button class="app-card app-card-interactive trip-item" data-open-trip="${escapeHtml(trip.id)}" type="button">
          <span><strong>${escapeHtml(trip.fromCity)} to ${escapeHtml(trip.toCity)}</strong><small>${escapeHtml(core.formatDate(trip.date))} at ${escapeHtml(trip.depTime)}</small></span>
          <em class="${trip.arrAt <= now ? "is-past" : ""}">${escapeHtml(trip.depAt > now ? `in ${core.countdown(trip.depAt - now)}` : trip.arrAt <= now ? "Finished" : core.tripStatus(trip, now).label)}</em>
        </button>`
        )
        .join("");
    }

    const ptsEl = document.getElementById("trips-points-text");
    const nextEl = document.getElementById("trips-points-next");
    const barEl = document.getElementById("trips-points-bar");
    if (ptsEl) ptsEl.textContent = `${points.toLocaleString("en-US")} points`;
    if (nextEl) nextEl.textContent = nextLabel;
    if (barEl) barEl.style.width = `${pct}%`;

    renderPartnerFleetGalleries();
  }

  const TIERS = [["MEMBER", 0], ["GOLD", 10000], ["PLATINUM", 50000]];

  function tierProgress(acc) {
    const points = Number(acc?.points) || 0;
    const idx = Math.max(0, TIERS.findIndex(([name]) => name === acc?.tier));
    const next = TIERS[idx + 1];
    if (!next) return { pct: 100, nextLabel: "Top tier reached" };
    const left = Math.max(0, next[1] - points);
    const name = next[0][0] + next[0].slice(1).toLowerCase();
    return { pct: Math.min(100, Math.round((points / next[1]) * 100)), nextLabel: `${left.toLocaleString("en-US")} to ${name}` };
  }

  function safeFleetImg(src) {
    const val = String(src || "").trim();
    if (/^images\/airlines\/[a-z0-9._-]+$/i.test(val) || /^https?:\/\//i.test(val) || /^data:image\/(png|jpe?g|webp|gif);base64,/i.test(val)) {
      return val;
    }
    return "images/airlines/emirates-a380.jpg";
  }

  function renderPartnerFleetGalleries() {
    if (typeof window.aerolinkGetAirlines !== "function") return;
    const activeAirlines = window.aerolinkGetAirlines().filter((a) => a && a.status === "ACTIVE");

    const expGrid = document.getElementById("experience-fleet-grid");
    if (expGrid && activeAirlines.length) {
      expGrid.innerHTML = activeAirlines
        .map(
          (air) => `
          <div class="app-card rounded-3xl overflow-hidden group reveal-on-scroll is-revealed">
            <div class="relative aspect-[16/10] overflow-hidden">
              <img alt="${escapeHtml(air.name)} ${escapeHtml(air.aircraft)}" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700" data-plane-img src="${escapeHtml(safeFleetImg(air.imageSrc))}" />
              <div class="absolute inset-0 bg-gradient-to-t from-[#050811]/85 via-transparent"></div>
              <div class="absolute bottom-3.5 left-3.5 right-3.5 p-3 rounded-xl hud-glass flex items-center justify-between gap-2">
                <span class="font-telemetry-mono text-xs font-bold truncate">${escapeHtml(air.badgeLabel)} · ${escapeHtml(air.aircraft)}</span>
                <span class="font-telemetry-mono text-xs ${escapeHtml(air.accentText || "text-primary")} font-bold shrink-0">${escapeHtml(air.flightNo || air.code)}</span>
              </div>
            </div>
          </div>`
        )
        .join("");
    }
  }

  document.getElementById("trips-upcoming-list")?.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-open-trip]");
    if (!btn) return;
    const id = btn.getAttribute("data-open-trip");
    if (!(await save(tripPath({ id }, "open")))) return;
    renderTripsHome();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  // ================= VIEW 2 (SCREENS 5-12): MULTI-STEP BOOKING ENGINE =================
  function showBookStep(stepKey) {
    document.querySelectorAll(".book-step").forEach((el) => el.classList.add("hidden"));
    const target = document.getElementById(`book-step-${stepKey}`);
    if (target) {
      target.classList.remove("hidden");
      target.classList.add("view-enter");
    }

    const progress = { search: 0, destinations: 0, dates: 0, results: 1, fare: 2, seat: 3, pay: 4 }[stepKey];
    const bar = document.getElementById("book-progress");
    if (bar) {
      bar.classList.toggle("hidden", progress === undefined);
      [...bar.children].forEach((li, i) => {
        li.className = i < progress ? "is-done" : i === progress ? "is-now" : "";
        if (i === progress) li.setAttribute("aria-current", "step");
        else li.removeAttribute("aria-current");
      });
    }

    if (stepKey === "search") renderSearchStep();
    if (stepKey === "destinations") renderDestinationsStep();
    if (stepKey === "dates") renderDatesStep();
    if (stepKey === "results") renderResultsStep();
    if (stepKey === "fare") renderFareStep();
    if (stepKey === "seat") openSeatStep();
    if (stepKey === "pay") renderPayStep();
    // Each step starts at its top, not where the last step was scrolled to.
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  // ================= VIEW 2 BOOKING ROUTE ARC: SMOOTH 60FPS FORWARD GLIDE =================
  let bookArcRafId = null;
  let bookArcStartTs = null;

  function updateBookRouteArcFrame(ts) {
    const stepEl = document.getElementById("book-step-search");
    const viewBookEl = document.getElementById("view-book");
    const planeEl = document.getElementById("book-route-plane");
    const trailEl = document.getElementById("book-route-progress-arc");

    if (
      !planeEl ||
      !stepEl ||
      !viewBookEl ||
      stepEl.classList.contains("hidden") ||
      viewBookEl.classList.contains("hidden")
    ) {
      bookArcRafId = null;
      return;
    }

    if (bookArcStartTs === null) bookArcStartTs = ts;
    const cycleMs = 4200;
    const raw = ((ts - bookArcStartTs) % cycleMs) / cycleMs;
    // Smooth cubic ease-in-out progress across [0..1]
    const t = raw < 0.5 ? 4 * raw * raw * raw : 1 - Math.pow(-2 * raw + 2, 3) / 2;

    // Quadratic Bezier: P0(22,52), P1(230,-4), P2(438,52)
    const mt = 1 - t;
    const x = mt * mt * 22 + 2 * mt * t * 230 + t * t * 438;
    const y = mt * mt * 52 + 2 * mt * t * -4 + t * t * 52;

    // Exact tangent angle in degrees (+X forward along route)
    const dx = 2 * mt * (230 - 22) + 2 * t * (438 - 230);
    const dy = 2 * mt * (-4 - 52) + 2 * t * (52 - -4);
    const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;

    // Soft opacity fade at departure & arrival beacons for seamless loop
    const alpha = raw < 0.1 ? raw / 0.1 : raw > 0.88 ? Math.max(0, (1 - raw) / 0.12) : 1;

    planeEl.setAttribute("transform", `translate(${x.toFixed(2)}, ${y.toFixed(2)}) rotate(${angleDeg.toFixed(2)})`);
    planeEl.style.opacity = alpha.toFixed(3);

    if (trailEl) {
      // Exact sub-Bezier from P0(22,52) to P(t) using De Casteljau split control point
      const cx = (1 - t) * 22 + t * 230;
      const cy = (1 - t) * 52 + t * -4;
      trailEl.setAttribute("d", `M 22 52 Q ${cx.toFixed(2)} ${cy.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)}`);
      trailEl.style.opacity = Math.max(0.25, alpha).toFixed(3);
    }

    bookArcRafId = requestAnimationFrame(updateBookRouteArcFrame);
  }

  function startBookArcLoop(resetCycle = false) {
    if (resetCycle) bookArcStartTs = null;
    if (bookArcRafId) return;
    bookArcRafId = requestAnimationFrame(updateBookRouteArcFrame);
  }

  function renderSearchStep() {
    const fromApt = getAirport(APP_STATE.fromCode);
    const toApt = getAirport(APP_STATE.toCode);

    document.getElementById("book-from-code").textContent = fromApt.code;
    document.getElementById("book-from-city").textContent = fromApt.city;
    document.getElementById("book-to-code").textContent = toApt.code;
    document.getElementById("book-to-city").textContent = toApt.city;

    const arcFrom = document.getElementById("book-arc-from");
    const arcTo = document.getElementById("book-arc-to");
    const arcDur = document.getElementById("book-arc-dur");
    if (arcFrom) arcFrom.textContent = fromApt.code;
    if (arcTo) arcTo.textContent = toApt.code;
    if (arcDur) arcDur.textContent = `${core.durationLabel(APP_STATE.fromCode, APP_STATE.toCode)} · DIRECT`;

    document.getElementById("book-date-display").textContent = core.formatDate(APP_STATE.selectedDate, true);
    document.getElementById("book-date-from-price").textContent = `from €${getDateFare(APP_STATE.selectedDate)}`;
    document.querySelectorAll("[data-alert-price]").forEach((el) => {
      const [from, to] = el.getAttribute("data-alert-price").split("-");
      el.textContent = `€${core.dateFare(from, to, APP_STATE.selectedDate, "Eco", getAirlineList())}`;
    });
    document.getElementById("book-travellers-label").textContent = `${APP_STATE.travellers} ${APP_STATE.travellers === 1 ? "adult" : "adults"}`;

    document.querySelectorAll("#book-cabin-pills button").forEach((btn) => {
      const isSelected = btn.getAttribute("data-cabin") === APP_STATE.cabin;
      btn.className = isSelected
        ? "py-1.5 rounded-lg text-xs font-bold bg-[#246bfd] text-white shadow-[0_6px_14px_rgba(36,107,253,0.4)] transition-all"
        : "py-1.5 rounded-lg text-xs font-semibold bg-surface-container-lowest text-text-secondary hover:text-text-primary transition-all";
    });

    startBookArcLoop(false);
  }

  document.getElementById("book-swap-btn")?.addEventListener("click", () => {
    const icon = document.getElementById("book-swap-icon");
    if (icon) icon.style.transform = icon.style.transform === "rotate(180deg)" ? "rotate(0deg)" : "rotate(180deg)";
    const tmp = APP_STATE.fromCode;
    APP_STATE.fromCode = APP_STATE.toCode;
    APP_STATE.toCode = tmp;
    renderSearchStep();
  });

  document.getElementById("book-pick-from")?.addEventListener("click", () => {
    APP_STATE.pickerTarget = "from";
    showBookStep("destinations");
  });
  document.getElementById("book-pick-to")?.addEventListener("click", () => {
    APP_STATE.pickerTarget = "to";
    showBookStep("destinations");
  });
  document.getElementById("book-open-dates-btn")?.addEventListener("click", () => showBookStep("dates"));
  document.getElementById("book-search-flights-btn")?.addEventListener("click", () => showBookStep("results"));

  document.getElementById("book-pax-dec")?.addEventListener("click", () => {
    APP_STATE.travellers = Math.max(1, APP_STATE.travellers - 1);
    renderSearchStep();
  });
  document.getElementById("book-pax-inc")?.addEventListener("click", () => {
    APP_STATE.travellers = Math.min(6, APP_STATE.travellers + 1);
    renderSearchStep();
  });

  document.getElementById("book-cabin-pills")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-cabin]");
    if (!btn) return;
    APP_STATE.cabin = btn.getAttribute("data-cabin") || "Eco";
    renderSearchStep();
  });

  document.querySelectorAll("[data-alert-route]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const [f, t] = (btn.getAttribute("data-alert-route") || "AMS-LIS").split("-");
      APP_STATE.fromCode = f;
      APP_STATE.toCode = t;
      renderSearchStep();
      showToast(`Route updated to ${f} → ${t}`);
    });
  });

  // Back buttons inside Book flow
  document.addEventListener("click", (e) => {
    const backBtn = e.target.closest("[data-book-back]");
    if (!backBtn) return;
    const step = backBtn.getAttribute("data-book-back");
    if (step) showBookStep(step);
  });

  // Screen 6: Destinations Picker (with Fuzzy Search DB fallback for misspelled cities)
  function durationFrom(code) {
    const other = APP_STATE.pickerTarget === "from" ? APP_STATE.toCode : APP_STATE.fromCode;
    return code === other ? "" : core.durationLabel(other, code);
  }

  function renderDestinationsStep(filterQuery = "") {
    const titleEl = document.getElementById("dest-picker-title");
    if (titleEl) titleEl.textContent = APP_STATE.pickerTarget === "from" ? "Flying from" : "Flying to";

    const listEl = document.getElementById("dest-list-container");
    if (!listEl) return;
    const q = filterQuery.trim().toLowerCase();
    let filtered = DESTINATIONS.filter(
      (d) =>
        !q ||
        d.code.toLowerCase().includes(q) ||
        d.city.toLowerCase().includes(q) ||
        d.airport.toLowerCase().includes(q)
    );

    let fuzzyBanner = "";
    if (q && filtered.length === 0 && typeof window.aerolinkFuzzySearch === "function") {
      const fuzzyHits = window.aerolinkFuzzySearch(filterQuery, "DESTINATION", 6);
      const matchedCodes = fuzzyHits.map((h) => h.actionPayload).filter(Boolean);
      filtered = matchedCodes
        .map((code) => DESTINATIONS.find((d) => d.code === code))
        .filter(Boolean);
      if (filtered.length > 0) {
        fuzzyBanner = `<div class="px-4 py-2.5 bg-primary/10 border-b border-border-hairline text-[11px] font-semibold text-primary flex items-center gap-1.5">
          <span class="material-symbols-outlined text-sm">auto_fix_high</span>
          <span>Closest destination match for "${escapeHtml(filterQuery)}": <strong>${escapeHtml(filtered[0].city)} (${escapeHtml(filtered[0].code)})</strong></span>
        </div>`;
      }
    }

    listEl.innerHTML =
      filtered.length === 0
        ? `<div class="p-6 text-center text-xs text-text-secondary">No destinations match "${escapeHtml(filterQuery)}".</div>`
        : fuzzyBanner +
          filtered
            .map(
              (d) => `
          <button type="button" data-select-airport="${escapeHtml(d.code)}" data-cursor-label="SELECT" class="w-full p-4 flex items-center justify-between gap-4 hover:bg-surface-container-low transition-colors text-left">
            <div class="flex items-center gap-4">
              <span class="font-telemetry-mono-bold text-sm text-primary w-10">${escapeHtml(d.code)}</span>
              <div>
                <div class="text-sm font-bold text-text-primary">${escapeHtml(d.city)}</div>
                <div class="text-xs text-text-secondary">${escapeHtml(d.airport)}</div>
              </div>
            </div>
            <span class="text-xs font-medium text-text-secondary">${escapeHtml(durationFrom(d.code))}</span>
          </button>`
            )
            .join("");
  }

  document.getElementById("dest-search-input")?.addEventListener("input", (e) => {
    renderDestinationsStep(e.target.value);
  });

  document.getElementById("dest-list-container")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-select-airport]");
    if (!btn) return;
    const code = btn.getAttribute("data-select-airport");
    if (!code) return;
    if (APP_STATE.pickerTarget === "from") {
      if (code === APP_STATE.toCode) APP_STATE.toCode = APP_STATE.fromCode;
      APP_STATE.fromCode = code;
    } else {
      if (code === APP_STATE.fromCode) APP_STATE.fromCode = APP_STATE.toCode;
      APP_STATE.toCode = code;
    }
    const searchInput = document.getElementById("dest-search-input");
    if (searchInput) searchInput.value = "";
    showBookStep("search");
  });

  // Screen 7: Pick a Date + Interactive Drag-to-Compare Fare Bars
  function renderDatesStep() {
    const month = APP_STATE.calMonth;
    const airlines = getAirlineList();
    const days = core.monthDays(month).map((iso) => ({
      iso,
      num: Number(iso.slice(8)),
      open: iso >= MIN_DATE && iso <= MAX_DATE,
      fare: getDateFare(iso, airlines)
    }));
    const open = days.filter((d) => d.open);
    const cheapest = open.reduce((a, b) => (b.fare < a.fare ? b : a), open[0]);

    setText("dates-route-subtitle", `${APP_STATE.fromCode} → ${APP_STATE.toCode} · ${core.monthLabel(month)}`);
    setText("cal-title", core.monthLabel(month));
    document.getElementById("cal-prev").disabled = month <= MIN_DATE.slice(0, 7);
    document.getElementById("cal-next").disabled = month >= MAX_DATE.slice(0, 7);

    document.getElementById("calendar-days-grid").innerHTML =
      "<div></div>".repeat(core.leadingBlanks(month)) +
      days
        .map((d) => {
          const isSelected = d.iso === APP_STATE.selectedDate;
          const isCheapest = d === cheapest;
          const cls = isSelected
            ? "bg-[#246bfd] text-white shadow-md scale-[1.03]"
            : isCheapest
            ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30"
            : "hover:bg-surface-container-low text-text-primary";
          const subCls = isSelected ? "text-blue-100" : isCheapest ? "text-emerald-600 dark:text-emerald-400" : "text-text-secondary";
          return `
          <button type="button" data-cal-date="${d.iso}" aria-label="${core.formatDate(d.iso, true)}, from €${d.fare}" aria-pressed="${isSelected}" ${d.open ? "" : "disabled"} class="rounded-xl py-2 px-1 flex flex-col items-center justify-center transition-all ${cls}">
            <span class="text-xs sm:text-sm font-bold">${d.num}</span>
            <span class="text-[10px] ${subCls}">${d.open ? `€${d.fare}` : "–"}</span>
          </button>`;
        })
        .join("");

    const maxFare = Math.max(...open.map((d) => d.fare));
    document.getElementById("fare-bars-container").innerHTML = days
      .map((d, idx) => {
        const color = !d.open
          ? "bg-slate-300 dark:bg-slate-700 opacity-30"
          : d.iso === APP_STATE.selectedDate
          ? "bg-[#246bfd]"
          : d === cheapest
          ? "bg-emerald-500"
          : "bg-slate-300 dark:bg-slate-700 hover:bg-primary/50";
        const height = d.open ? Math.max(20, Math.round((d.fare / maxFare) * 100)) : 12;
        return `<div style="height: ${height}%; animation-delay: ${idx * 3}ms;" class="fare-chart-bar flex-1 rounded-t-md transition-colors ${color}" title="${core.formatDate(d.iso)}${d.open ? ` · €${d.fare}` : ""}"></div>`;
      })
      .join("");
    const shortMonth = core.monthLabel(month).slice(0, 3);
    setText("fare-axis-start", `1 ${shortMonth}`);
    setText("fare-axis-mid", `15 ${shortMonth}`);
    setText("fare-axis-end", `${days.length} ${shortMonth}`);

    const label = core.formatDate(APP_STATE.selectedDate);
    const fare = getDateFare(APP_STATE.selectedDate, airlines);
    setText("fare-chart-price", `€${fare}`);
    setText("fare-chart-date", label);
    setText("dates-confirm-label", `Show ${label} flights`);
    const tip = document.getElementById("cheapest-day-tip");
    if (tip && cheapest) tip.dataset.date = cheapest.iso;
    if (cheapest) {
      const saving = fare - cheapest.fare;
      setText(
        "cheapest-day-text",
        `Cheapest day in ${core.monthLabel(month).split(" ")[0]} is ${core.formatDate(cheapest.iso)} at €${cheapest.fare}.${saving > 0 ? ` You save €${saving}.` : ""}`
      );
    }
  }

  function showMonth(step) {
    APP_STATE.calMonth = core.addMonths(APP_STATE.calMonth, step);
    renderDatesStep();
  }
  document.getElementById("cal-prev")?.addEventListener("click", () => showMonth(-1));
  document.getElementById("cal-next")?.addEventListener("click", () => showMonth(1));

  document.getElementById("calendar-days-grid")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-cal-date]");
    if (!btn || btn.disabled) return;
    selectDate(btn.getAttribute("data-cal-date"));
    renderDatesStep();
  });

  // Drag or click across the fare bars to pick a day
  (function bindFareBarScrub() {
    const container = document.getElementById("fare-bars-container");
    if (!container) return;
    let dragging = false;

    function pickFromEvent(clientX) {
      const rect = container.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(0.999, (clientX - rect.left) / rect.width));
      const days = core.monthDays(APP_STATE.calMonth);
      const iso = days[Math.floor(ratio * days.length)];
      if (iso !== APP_STATE.selectedDate && iso >= MIN_DATE && iso <= MAX_DATE) {
        selectDate(iso);
        renderDatesStep();
      }
    }

    container.addEventListener("pointerdown", (e) => {
      dragging = true;
      container.setPointerCapture(e.pointerId);
      pickFromEvent(e.clientX);
    });
    container.addEventListener("pointermove", (e) => {
      if (dragging) pickFromEvent(e.clientX);
    });
    container.addEventListener("pointerup", () => { dragging = false; });
    container.addEventListener("pointercancel", () => { dragging = false; });
  })();

  document.getElementById("cheapest-day-tip")?.addEventListener("click", (e) => {
    if (e.currentTarget.dataset.date) selectDate(e.currentTarget.dataset.date);
    renderDatesStep();
  });
  document.getElementById("dates-confirm-btn")?.addEventListener("click", () => showBookStep("results"));

  // Screen 8: Flight Results
  function getFlightsForSelection() {
    return core
      .flights(APP_STATE.fromCode, APP_STATE.toCode, APP_STATE.selectedDate, APP_STATE.cabin, getAirlineList())
      .map((f) => ({
        ...f,
        imageSrc: safeFleetImg(f.imageSrc),
        badgeTone: f.badge === "Lowest fare" ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" : "bg-blue-500/15 text-primary"
      }));
  }

  function renderResultsStep() {
    const cabinName = APP_STATE.cabin === "Prem" ? "Premium" : APP_STATE.cabin === "Biz" ? "Business" : "Economy";
    document.getElementById("results-route-title").textContent = `${APP_STATE.fromCode} → ${APP_STATE.toCode}`;
    document.getElementById("results-route-subtitle").textContent = `${core.formatDate(APP_STATE.selectedDate)} · ${APP_STATE.travellers} ${APP_STATE.travellers === 1 ? "traveller" : "travellers"} · ${cabinName}`;

    document.querySelectorAll("#results-sort-tabs button").forEach((btn) => {
      const active = btn.getAttribute("data-sort") === APP_STATE.sortBy;
      btn.className = active
        ? "py-2 rounded-xl text-xs font-bold bg-surface-elevated shadow-sm text-text-primary transition-all"
        : "py-2 rounded-xl text-xs font-semibold text-text-secondary hover:text-text-primary transition-all";
    });

    let list = getFlightsForSelection();
    if (APP_STATE.nonstopOnly) list = list.filter((f) => f.nonstop);

    if (APP_STATE.sortBy === "cheapest") list.sort((a, b) => a.price - b.price);
    else if (APP_STATE.sortBy === "fastest") list.sort((a, b) => a.durationMins - b.durationMins || a.price - b.price);
    else list.sort((a, b) => a.score - b.score);

    const container = document.getElementById("results-flights-list");
    if (!container) return;
    if (!list.length) {
      container.innerHTML = `<div class="trips-empty"><strong>No flights found</strong><p>Try another date, or show flights with a stop.</p></div>`;
      return;
    }

    container.innerHTML = list
      .map(
        (f) => `
      <button type="button" data-select-flight="${escapeHtml(f.id)}" class="app-card app-card-interactive rounded-3xl p-5 text-left w-full">
        <div class="flex items-center justify-between gap-2 mb-3">
          <div class="flex items-center gap-2.5">
            <img src="${escapeHtml(f.imageSrc)}" alt="${escapeHtml(f.airline)}" class="w-11 h-7 rounded-lg object-cover border border-border-hairline shrink-0" />
            <div>
              <div class="text-xs font-bold text-text-primary">${escapeHtml(f.airline)}</div>
              <div class="font-telemetry-mono text-[10px] text-text-secondary">${escapeHtml(f.flightNo)} · ${escapeHtml(f.aircraft)}</div>
            </div>
          </div>
          ${f.badge ? `<span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold ${f.badgeTone}">${escapeHtml(f.badge)}</span>` : ""}
        </div>

        <div class="grid grid-cols-12 items-center gap-2 mb-4">
          <div class="col-span-3">
            <div class="text-2xl font-extrabold text-text-primary">${escapeHtml(f.dep)}</div>
          </div>
          <div class="col-span-6 text-center">
            <div class="text-[11px] text-text-secondary mb-1">${escapeHtml(f.duration)}</div>
            <div class="h-0.5 w-full bg-border-variant relative flex items-center justify-center">
              <span class="w-2 h-2 rounded-full ${f.nonstop ? "bg-emerald-500" : "bg-amber-500"}"></span>
            </div>
            <div class="text-[11px] text-text-secondary mt-1">${escapeHtml(f.stops)}</div>
          </div>
          <div class="col-span-3 text-right">
            <div class="text-2xl font-extrabold text-text-primary">${escapeHtml(f.arr)}${f.arrDay ? `<sup class="text-[11px] font-semibold text-text-secondary">+${f.arrDay}</sup>` : ""}</div>
          </div>
        </div>

        <div class="flex items-end justify-between pt-3 border-t border-border-hairline">
          <div>
            <div class="text-xs text-text-secondary">per person</div>
          </div>
          <div class="flex items-center gap-1 text-xl font-extrabold text-text-primary">
            <span>€${f.price}</span>
            <span class="material-symbols-outlined text-base text-text-secondary">chevron_right</span>
          </div>
        </div>
      </button>`
      )
      .join("");
  }

  document.getElementById("results-sort-tabs")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-sort]");
    if (!btn) return;
    APP_STATE.sortBy = btn.getAttribute("data-sort") || "best";
    renderResultsStep();
  });

  document.getElementById("results-filter-nonstop")?.addEventListener("click", () => {
    APP_STATE.nonstopOnly = !APP_STATE.nonstopOnly;
    document.getElementById("results-filter-nonstop").setAttribute("aria-pressed", String(APP_STATE.nonstopOnly));
    showToast(APP_STATE.nonstopOnly ? "Showing nonstop flights only" : "Showing all flights");
    renderResultsStep();
  });

  document.getElementById("results-flights-list")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-select-flight]");
    if (!btn) return;
    const id = btn.getAttribute("data-select-flight");
    APP_STATE.selectedFlight = getFlightsForSelection().find((f) => f.id === id) || getFlightsForSelection()[0];
    const tiers = getFareTiers();
    if (!tiers.some((t) => t.key === APP_STATE.selectedFareKey)) APP_STATE.selectedFareKey = tiers[0].key;
    APP_STATE.selectedSeats = [];
    showBookStep("fare");
  });

  // Screen 9: Choose Your Fare
  function getFareTiers() {
    const flight = APP_STATE.selectedFlight || getFlightsForSelection()[0];
    const tiers = core.fareTiers(flight.ecoPrice, APP_STATE.cabin);
    return tiers.map((t) => ({
      ...t,
      tag: t.key === "flex" ? "Bag included" : "",
      deltaLabel: `${t.price === tiers[0].price ? "Base fare" : `+€${t.price - tiers[0].price}`} · ${t.points.toLocaleString("en-US")} pts`,
      refundable: t.refundable ? "Refundable" : "Non-refundable",
      refundTone: t.refundable ? "text-emerald-600 dark:text-emerald-400" : "text-text-secondary",
      perks: t.perks.map(([icon, text]) => ({ icon, text }))
    }));
  }

  const getSelectedTier = () => {
    const tiers = getFareTiers();
    return tiers.find((t) => t.key === APP_STATE.selectedFareKey) || tiers[0];
  };

  function renderFareStep() {
    const f = APP_STATE.selectedFlight || getFlightsForSelection()[0];
    document.getElementById("fare-flight-subtitle").textContent = `${f.flightNo} · ${f.dep} → ${arrivalLabel(f.arr, f.arrDay)} · ${f.duration}`;

    const tiers = getFareTiers();
    const listEl = document.getElementById("fare-options-list");
    if (listEl) {
      listEl.innerHTML = tiers
        .map((t) => {
          const selected = t.key === APP_STATE.selectedFareKey;
          return `
          <button type="button" data-select-fare="${escapeHtml(t.key)}" data-cursor-label="FARE" class="app-card rounded-3xl p-5 text-left w-full border-2 transition-all ${
            selected ? "border-[#246bfd] ring-2 ring-[#246bfd]/20" : "border-transparent hover:border-primary/40"
          }">
            <div class="flex items-start justify-between gap-3 pb-4 border-b border-border-hairline">
              <div class="flex items-start gap-3">
                <span class="w-5 h-5 mt-0.5 rounded-full border-2 flex items-center justify-center ${
                  selected ? "border-[#246bfd] bg-[#246bfd]" : "border-border-subtle"
                }">
                  ${selected ? `<span class="w-2 h-2 rounded-full bg-white"></span>` : ""}
                </span>
                <div>
                  <div class="flex items-center gap-2">
                    <span class="text-base font-extrabold text-text-primary">${escapeHtml(t.name)}</span>
                    ${t.tag ? `<span class="px-2.5 py-0.5 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 text-[10px] font-bold">${escapeHtml(t.tag)}</span>` : ""}
                  </div>
                  <div class="text-xs text-text-secondary mt-0.5">${escapeHtml(t.deltaLabel)}</div>
                </div>
              </div>
              <div class="text-right">
                <div class="text-xl font-extrabold text-text-primary">€${t.price}</div>
                <div class="text-[11px] font-semibold ${t.refundTone}">${escapeHtml(t.refundable)}</div>
              </div>
            </div>

            <div class="pt-3.5 space-y-2">
              ${t.perks
                .map(
                  (p) => `
                <div class="flex items-center gap-2.5 text-xs text-text-secondary">
                  <span class="material-symbols-outlined text-[16px]">${escapeHtml(p.icon)}</span>
                  <span>${escapeHtml(p.text)}</span>
                </div>`
                )
                .join("")}
            </div>
          </button>`;
        })
        .join("");
    }

    const activeTier = getSelectedTier();
    const total = activeTier.price * APP_STATE.travellers;
    document.getElementById("fare-summary-label").textContent = `${activeTier.name.toUpperCase()} TOTAL`;
    document.getElementById("fare-summary-price").textContent = `€${total}`;
  }

  document.getElementById("fare-options-list")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-select-fare]");
    if (!btn) return;
    APP_STATE.selectedFareKey = btn.getAttribute("data-select-fare") || "flex";
    renderFareStep();
  });

  document.getElementById("fare-continue-seats")?.addEventListener("click", () => {
    APP_STATE.selectedSeats = [];
    showBookStep("seat");
  });

  // Screen 10: Interactive 2D Aircraft Cabin Seat Map (Business 2-2 + Economy 3-3)
  function build2DCabinMapHtml(selectedList, dataAttrName, fareKey, takenSet) {
    const blockedSeat = (col) => `<div class="h-8 rounded-lg seat-blocked flex items-center justify-center text-[11px] font-bold select-none" title="Not included in your fare">${col}</div>`;
    const selectedSet = new Set(selectedList || []);
    const bizCols = ["A", "B", "E", "F"];
    const ecoCols = ["A", "B", "C", "D", "E", "F"];

    let html = `
      <div class="rounded-t-[70px] rounded-b-[28px] border-2 border-border-hairline bg-surface-container-low/70 px-3 pt-4 pb-5 relative overflow-hidden">
        <!-- Cockpit Nose Cone -->
        <div class="flex flex-col items-center mb-3 pb-2.5 border-b border-dashed border-border-hairline">
          <div class="w-16 h-6 rounded-t-full bg-slate-900/90 dark:bg-sky-500/20 border border-sky-400/40 flex items-center justify-center mb-1">
            <span class="font-telemetry-mono-bold text-[8px] tracking-widest text-sky-400">COCKPIT</span>
          </div>
          <span class="text-[10px] font-telemetry-mono text-text-secondary">FRONT · BOARDING DOOR L1</span>
        </div>

        <!-- Business 2-2 Cabin (Rows 1-2) -->
        <div class="text-center font-telemetry-mono-bold text-[10px] text-amber-500 mb-1.5 tracking-widest">BUSINESS · 2–2 LIE-FLAT</div>
        <div class="grid grid-cols-6 gap-1.5 text-center text-[10px] font-telemetry-mono text-text-secondary mb-1">
          <span></span><span>A</span><span>B</span><span>AISLE</span><span>E</span><span>F</span>
        </div>`;

    for (let row = 1; row <= 2; row++) {
      html += `<div class="grid grid-cols-6 gap-1.5 items-center mb-1.5">
        <span class="text-[11px] font-telemetry-mono font-bold text-text-secondary text-center">${row}</span>`;
      bizCols.forEach((col, idx) => {
        if (idx === 2) {
          html += `<span class="text-[9px] font-telemetry-mono text-amber-500 text-center"></span>`;
        }
        const seatId = `${row}${col}`;
        const taken = takenSet.has(seatId);
        const mine = selectedSet.has(seatId);
        if (taken) {
          html += `<div class="h-8 rounded-lg bg-slate-300 dark:bg-slate-700/80 text-slate-500 flex items-center justify-center text-[11px] font-bold select-none">${col}</div>`;
        } else if (!core.seatAllowed(seatId, fareKey)) {
          html += blockedSeat(col);
        } else if (mine) {
          html += `<button type="button" ${dataAttrName}="${seatId}" class="h-8 rounded-lg bg-[#246bfd] text-white flex items-center justify-center text-[11px] font-bold shadow-md ring-2 ring-sky-300 seat-selected-pop">${seatId}</button>`;
        } else {
          html += `<button type="button" ${dataAttrName}="${seatId}" class="h-8 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-[#246bfd] hover:text-white flex items-center justify-center text-[11px] font-bold transition-colors">${col}</button>`;
        }
      });
      html += `</div>`;
    }

    html += `
        <!-- Economy 3-3 Cabin (Rows 6-20) -->
        <div class="text-center font-telemetry-mono-bold text-[10px] text-text-secondary mt-3 pt-2.5 border-t border-dashed border-border-hairline mb-1.5 tracking-widest">ECONOMY CABIN · 3–3 ROWS</div>
        <div class="grid grid-cols-8 gap-1.5 text-center text-[10px] font-telemetry-mono text-text-secondary mb-2">
          <span>ROW</span><span>A</span><span>B</span><span>C</span><span>AISLE</span><span>D</span><span>E</span><span>F</span>
        </div>`;

    for (let row = 6; row <= 20; row++) {
      if (row === 11 || row === 12) {
        html += `<div class="flex items-center justify-between text-[9px] font-telemetry-mono-bold text-primary py-1.5 px-1 bg-primary/5 rounded-lg my-1">
          <span>◀ WING EXIT</span><span>EXTRA LEGROOM · ROW ${row}</span><span>EXIT WING ▶</span>
        </div>`;
      }
      const price = core.seatPrice(`${row}A`, fareKey);
      const isLegroom = row === 11 || row === 12;

      html += `<div class="grid grid-cols-8 gap-1.5 items-center mb-1.5">
        <span class="text-[11px] font-telemetry-mono text-text-secondary text-center">${row}</span>`;

      ecoCols.forEach((col, cIdx) => {
        if (cIdx === 3) {
          html += `<span class="text-[10px] font-telemetry-mono text-text-secondary text-center">${fareKey === "business" ? "" : price === 0 ? "Free" : "€" + price}</span>`;
        }
        const seatId = `${row}${col}`;
        const taken = takenSet.has(seatId);
        const mine = selectedSet.has(seatId);

        if (taken) {
          html += `<div class="h-8 rounded-lg bg-slate-300 dark:bg-slate-700/80 text-slate-500 flex items-center justify-center text-[11px] font-bold select-none">${col}</div>`;
        } else if (!core.seatAllowed(seatId, fareKey)) {
          html += blockedSeat(col);
        } else if (mine) {
          html += `<button type="button" ${dataAttrName}="${seatId}" class="h-8 rounded-lg bg-[#246bfd] text-white flex items-center justify-center text-[10px] font-bold shadow-md ring-2 ring-sky-300 seat-selected-pop">${seatId}</button>`;
        } else if (isLegroom) {
          html += `<button type="button" ${dataAttrName}="${seatId}" class="h-8 rounded-lg bg-blue-100 dark:bg-blue-900/45 border border-blue-300 dark:border-blue-600 text-blue-700 dark:text-blue-200 hover:bg-[#246bfd] hover:text-white flex items-center justify-center text-[11px] font-bold transition-colors">${col}</button>`;
        } else {
          html += `<button type="button" ${dataAttrName}="${seatId}" class="h-8 rounded-lg bg-surface-container-lowest border border-border-hairline text-text-primary hover:border-primary flex items-center justify-center text-[11px] font-bold transition-colors">${col}</button>`;
        }
      });

      html += `</div>`;
    }

    html += `
        <div class="text-center font-telemetry-mono text-[9px] text-text-secondary mt-3 pt-2 border-t border-dashed border-border-hairline">REAR GALLEY · LAVATORIES · AFT EXIT</div>
      </div>`;
    return html;
  }

  async function openActiveSeatView() {
    renderActiveSeatView();
    const p = activeTrip();
    if (p && (await loadSeats(p.flightNo, p.date))) renderActiveSeatView();
  }

  function renderActiveSeatView() {
    const grid = document.getElementById("seats-view-cabin-grid");
    const p = activeTrip();
    if (!grid || !p) return;
    const locked = p.depAt <= Date.now();
    setText("seats-view-readout", `You have ${p.seats.map((seat) => `${seat} (${describeSeatPosition(seat).match(/\((\w+)/)?.[1].toLowerCase() || "seat"})`).join(", ")}. ${locked ? "This flight has left, so it cannot be changed." : "To change it, tap a free seat below."}`);
    grid.innerHTML = build2DCabinMapHtml(p.seats, "data-active-view-seat", p.fareKey, takenSeats(p.flightNo, p.date, p.seats));
  }

  // One rule for changing a booked seat, whichever screen it is done from.
  async function changeBookedSeat(seat) {
    const trip = activeTrip();
    if (!trip) return;
    if (trip.depAt <= Date.now()) {
      showToast("This flight has departed, so the seat cannot be changed.");
      return;
    }
    const result = core.changeSeat(trip, seat);
    if (!result.ok) {
      showToast(result.reason);
      return;
    }
    const saved = await save(tripPath(trip, "seat"), { seat });
    await loadSeats(trip.flightNo, trip.date);
    if (!saved) {
      renderActiveSeatView();
      return;
    }
    renderActiveSeatView();
    renderBoardingPass();
    showToast(`Seat changed to ${seat}`);
  }

  document.getElementById("seats-view-cabin-grid")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-active-view-seat]");
    if (btn) changeBookedSeat(btn.getAttribute("data-active-view-seat"));
  });

  async function openCabinSeatMapModal() {
    const p = activeTrip();
    if (!p || !(await loadSeats(p.flightNo, p.date))) return;
    openModal(
      `Seat ${seatList(p)}`,
      `<div class="max-h-[55vh] overflow-y-auto pr-1" id="modal-2d-seat-scroll">
        ${build2DCabinMapHtml(p.seats, "data-modal-pick-seat", p.fareKey, takenSeats(p.flightNo, p.date, p.seats))}
      </div>`
    );
    document.getElementById("modal-2d-seat-scroll")?.addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-modal-pick-seat]");
      if (!btn) return;
      await changeBookedSeat(btn.getAttribute("data-modal-pick-seat"));
      openCabinSeatMapModal();
    });
  }

  async function openSeatStep() {
    renderSeatStep();
    const flight = APP_STATE.selectedFlight;
    if (!flight || !(await loadSeats(flight.flightNo, APP_STATE.selectedDate)) || APP_STATE.selectedFlight !== flight) return;
    const taken = takenSeats(flight.flightNo, APP_STATE.selectedDate);
    APP_STATE.selectedSeats = APP_STATE.selectedSeats.filter((seat) => !taken.has(seat));
    renderSeatStep();
  }

  function renderSeatStep() {
    const f = APP_STATE.selectedFlight || getFlightsForSelection()[0];
    document.getElementById("seat-aircraft-subtitle").textContent = `${f.airline} · ${f.aircraft} · ${APP_STATE.selectedFareKey === "business" ? "rows 1 to 2" : "rows 6 to 20"}`;

    const grid = document.getElementById("seat-map-grid");
    if (grid) {
      grid.innerHTML = build2DCabinMapHtml(APP_STATE.selectedSeats, "data-pick-seat", APP_STATE.selectedFareKey, takenSeats(f.flightNo, APP_STATE.selectedDate));
    }

    const needed = APP_STATE.travellers;
    const remaining = Math.max(0, needed - APP_STATE.selectedSeats.length);
    const labelEl = document.getElementById("seat-selected-label");
    const feeEl = document.getElementById("seat-fee-label");
    const ctaBtn = document.getElementById("seat-continue-pay");

    if (labelEl) {
      labelEl.textContent = APP_STATE.selectedSeats.length
        ? APP_STATE.selectedSeats.map((s) => describeSeatPosition(s)).join(" · ")
        : "None yet";
    }

    const seatIncluded = APP_STATE.selectedFareKey !== "light";
    const totalSeatCost = seatIncluded
      ? 0
      : APP_STATE.selectedSeats.reduce((sum, s) => sum + core.seatPrice(s, "light"), 0);
    if (feeEl) feeEl.textContent = seatIncluded ? "Included" : totalSeatCost === 0 ? "Free" : `€${totalSeatCost}`;

    if (ctaBtn) {
      if (remaining > 0) {
        ctaBtn.textContent = `Choose ${remaining} more ${remaining === 1 ? "seat" : "seats"}`;
        ctaBtn.className = "px-6 py-3.5 rounded-xl bg-surface-container-highest text-text-secondary font-bold text-sm transition-all";
      } else {
        ctaBtn.textContent = `Continue to payment →`;
        ctaBtn.className = "px-6 py-3.5 rounded-xl bg-[#246bfd] hover:bg-[#1d5be0] text-white font-bold text-sm shadow-lg transition-all";
      }
    }
  }

  document.getElementById("seat-map-grid")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-pick-seat]");
    if (!btn) return;
    const seatId = btn.getAttribute("data-pick-seat");
    if (!seatId) return;
    const idx = APP_STATE.selectedSeats.indexOf(seatId);
    if (idx >= 0) {
      APP_STATE.selectedSeats.splice(idx, 1);
    } else {
      if (APP_STATE.selectedSeats.length >= APP_STATE.travellers) {
        APP_STATE.selectedSeats.shift();
      }
      APP_STATE.selectedSeats.push(seatId);
    }
    renderSeatStep();
  });

  document.getElementById("seat-auto-pick-btn")?.addEventListener("click", () => {
    const f = APP_STATE.selectedFlight || getFlightsForSelection()[0];
    const taken = takenSeats(f.flightNo, APP_STATE.selectedDate);
    const column = { Window: "AF", Aisle: "CD", "Extra Legroom": "AF" }[traveller().seatPref] || "AF";
    const business = APP_STATE.selectedFareKey === "business";
    const legroom = traveller().seatPref === "Extra Legroom";
    const all = (business ? [1, 2] : [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20])
      .flatMap((row) => (business ? "ABEF" : "ABCDEF").split("").map((col) => ({ id: `${row}${col}`, row, col })))
      .filter((x) => !taken.has(x.id));
    const rank = (x) => (legroom && (x.row === 11 || x.row === 12) ? 0 : 10) + (column.includes(x.col) ? 0 : 1);
    APP_STATE.selectedSeats = all.sort((a, b) => rank(a) - rank(b)).slice(0, APP_STATE.travellers).map((x) => x.id);
    renderSeatStep();
    showToast(`Auto-selected ${APP_STATE.selectedSeats.join(", ")}`);
  });

  document.getElementById("seat-continue-pay")?.addEventListener("click", () => {
    if (APP_STATE.selectedSeats.length < APP_STATE.travellers) {
      showToast(`Please choose ${APP_STATE.travellers - APP_STATE.selectedSeats.length} more seat(s) first`);
      return;
    }
    showBookStep("pay");
  });

  // Screen 11: Review and Pay
  function getPaymentBreakdown() {
    const tier = getSelectedTier();
    return {
      tier,
      ...core.priceBreakdown({ tier, travellers: APP_STATE.travellers, seats: APP_STATE.selectedSeats, memberTier: getAccount()?.tier })
    };
  }

  function renderPayStep() {
    const fullName = passengerName();
    const { tier, fare, seatFee, taxes, discount, total } = getPaymentBreakdown();
    const n = APP_STATE.travellers;

    setText("pay-pax-header", n === 1 ? "PASSENGER" : `LEAD PASSENGER · ${n} ADULTS`);
    setText("pay-pax-initials", fullName.split(/\s+/).map((p) => p[0]).join("").slice(0, 2).toUpperCase());
    setText("pay-pax-name", fullName);
    setText("pay-pax-doc", getAccount()?.email || "");
    setText("pay-summary-seat", APP_STATE.selectedSeats.join(", "));
    setText("pay-summary-bag", tier.bagText);
    setText("pay-wallet-sub", `€${traveller().walletBalance.toFixed(2)} balance`);
    const meal = document.getElementById("pay-meal-select");
    if (meal) {
      meal.value = traveller().mealPref;
      meal.dispatchEvent(new Event("change"));
    }

    setText("pay-line-fare-label", `${tier.name} fare × ${n}`);
    setText("pay-line-fare", `€${fare}`);
    setText("pay-line-seat", tier.key !== "light" ? "Included" : seatFee === 0 ? "Free" : `€${seatFee}`);
    setText("pay-line-tax", `€${taxes}`);
    const discountRow = document.getElementById("pay-line-discount-row");
    if (discountRow) discountRow.style.display = discount ? "" : "none";
    setText("pay-total-amount", `€${total}`);
    setText("pay-confirm-btn", `Confirm booking · €${total}`);
  }

  document.getElementById("pay-confirm-btn")?.addEventListener("click", async (e) => {
    const button = e.currentTarget;
    const flight = APP_STATE.selectedFlight;
    if (!getAccount() || !flight || APP_STATE.selectedSeats.length !== APP_STATE.travellers) {
      showBookStep("search");
      return;
    }
    if (button.disabled) return;
    const { tier, total } = getPaymentBreakdown();
    const payWithWallet = document.querySelector('input[name="pay-method"]:checked')?.value === "wallet";
    if (payWithWallet && traveller().walletBalance < total) {
      showToast(`Your wallet has €${traveller().walletBalance.toFixed(2)}. Choose the demo card instead.`);
      return;
    }

    // The server works out the price again and refuses the booking if it does not match "total".
    button.disabled = true;
    const saved = await save("/api/trips", {
      from: APP_STATE.fromCode,
      to: APP_STATE.toCode,
      date: APP_STATE.selectedDate,
      flightId: flight.id,
      fareKey: tier.key,
      seats: APP_STATE.selectedSeats,
      meal: document.getElementById("pay-meal-select")?.value || "Standard",
      pay: payWithWallet ? "wallet" : "card",
      total
    });
    button.disabled = false;
    if (!saved) {
      if (!getAccount()) return;
      await loadSeats(flight.flightNo, APP_STATE.selectedDate);
      const taken = takenSeats(flight.flightNo, APP_STATE.selectedDate);
      if (APP_STATE.selectedSeats.some((seat) => taken.has(seat))) showBookStep("seat");
      return;
    }
    const trip = activeTrip();
    const points = tier.points * trip.travellers;

    setText("booked-email-note", "Your trip is saved to your account. This is a demo, so no email or airline ticket is issued.");
    setText("booked-pnr", trip.pnr);
    setText("booked-from-code", trip.fromCode);
    setText("booked-from-city", trip.fromCity);
    setText("booked-to-code", trip.toCode);
    setText("booked-to-city", trip.toCity);
    setText("booked-datetime", `${core.formatDate(trip.date, true)} · ${trip.depTime} · ${trip.flightNo}`);
    setText("booked-seat", seatList(trip));
    setText("booked-fare", trip.fare);
    setText("booked-paid", `€${total}`);

    APP_STATE.selectedFlight = null;
    APP_STATE.selectedSeats = [];
    renderNotifBadges();
    showBookStep("booked");
    showToast(`Booked ${trip.fromCode} → ${trip.toCode} · +${points.toLocaleString("en-US")} points`);
  });

  document.getElementById("booked-view-pass-btn")?.addEventListener("click", () => {
    window.aerolinkSwitchView("pass");
  });
  document.getElementById("booked-mytrips-btn")?.addEventListener("click", () => {
    showBookStep("search");
    window.aerolinkSwitchView("trips");
  });
  // ================= VIEW 3 (SCREEN 13): BOARDING PASS (TAP TO FLIP) =================
  function renderBoardingPass() {
    const p = activeTrip();
    if (!p) return;
    const parts = passengerName().trim().toUpperCase().split(/\s+/);
    const extra = p.seats.length - 1;
    const status = core.tripStatus(p);

    setText("pass-boarding-alert", `${core.formatDate(p.date)} · Boarding starts ${p.boardingTime} · Gate ${p.gate}`);
    setText("pass-from", p.fromCode);
    setText("pass-dep-time", p.depTime);
    setText("pass-to", p.toCode);
    setText("pass-arr-time", arrivalLabel(p.arrTime, p.arrDay));
    setText("pass-gate", p.gate);
    setText("pass-seat", `${p.seats[0]}${extra ? ` +${extra}` : ""}`);
    setText("pass-flight-num", p.flightNo.replace(/^\D+/, ""));
    setText("pass-pax-upper", parts.length > 1 ? `${parts[parts.length - 1]} / ${parts.slice(0, -1).join(" ")}` : parts[0]);
    setText("pass-pnr-code", p.pnr);
    setText("pass-back-pnr", p.pnr);
    setText("pass-status", status.label);
    setText("pass-tier", getAccount()?.tier || "MEMBER");
    setText("pass-bag", p.bagTag ? `Cabin bag + ${p.bagText}` : "Cabin bag only");
    setText("pass-airline-label", `${p.airline} · ${p.aircraft}`);
    setText("pass-seat-detail-label", extra ? `Seats ${seatList(p)}` : describeSeatPosition(p.seats[0]));
    const zone = document.getElementById("pass-seat")?.parentElement?.nextElementSibling?.lastElementChild;
    if (zone) zone.textContent = p.zone;
  }

  document.getElementById("pass-view-seatmap-btn")?.addEventListener("click", openCabinSeatMapModal);
  window.aerolinkOpenSeatMapModal = openCabinSeatMapModal;

  const passFlipCard = document.getElementById("pass-flip-card");
  if (passFlipCard) {
    const toggleFlip = () => passFlipCard.classList.toggle("is-flipped");
    passFlipCard.addEventListener("click", toggleFlip);
    passFlipCard.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        toggleFlip();
      }
    });
  }

  document.getElementById("pass-share-btn")?.addEventListener("click", () => {
    const p = activeTrip();
    if (!p) return;
    const text = `${p.flightNo} ${p.fromCity} to ${p.toCity}, ${core.formatDate(p.date, true)} at ${p.depTime}. Gate ${p.gate}, seat ${seatList(p)}. Booking ${p.pnr}.`;
    (navigator.clipboard?.writeText(text) || Promise.reject())
      .then(() => showToast("Flight details copied"))
      .catch(() => openModal("Flight details", `<p class="text-sm text-text-primary">${escapeHtml(text)}</p>`));
  });

  // ================= VIEW 4 (SCREEN 14): LIVE 3D ORBITAL FLIGHT RADAR TRACKER =================
  let radarRafId = null;
  let radarTrip = null;
  let lastTelemetryUpdateTs = 0;

  // Altitude and speed follow a normal climb, cruise and descent for the scheduled times.
  function flightTelemetry(trip, now = Date.now()) {
    const status = core.tripStatus(trip, now);
    const airborne = status.key === "air";
    const mins = (trip.arrAt - trip.depAt) / 60000;
    const elapsed = status.progress * mins;
    const phase = airborne ? Math.min(1, elapsed / 25, (mins - elapsed) / 30) : 0;
    return {
      status,
      altitude: Math.round((11278 * phase) / 10) * 10,
      speed: airborne ? Math.round(280 + 562 * phase) : 0,
      etaLabel: status.key === "landed" ? "LANDED" : airborne ? "LANDS IN" : "DEPARTS IN",
      eta: status.key === "landed" ? arrivalLabel(trip.arrTime, trip.arrDay) : core.countdown((airborne ? trip.arrAt : trip.depAt) - now)
    };
  }

  function renderRadarTelemetry(trip) {
    const f = flightTelemetry(trip);
    const pct = Math.round(f.status.progress * 100);
    setText("track-status", f.status.label);
    const live = document.getElementById("track-live");
    if (live) live.style.display = f.status.key === "air" ? "" : "none";
    setText("track-message", f.status.key === "air"
      ? `In the air. You land in ${trip.toCity} in about ${f.eta}.`
      : f.status.key === "landed"
      ? `Landed in ${trip.toCity} at ${arrivalLabel(trip.arrTime, trip.arrDay)}.`
      : `Leaves in ${f.eta} from gate ${trip.gate}. The live map appears here after take-off.`);
    setText("track-progress-pct", `${pct}%`);
    setText("track-alt-val", f.altitude.toLocaleString("en-US"));
    setText("track-spd-val", String(f.speed));
    setText("track-eta-label", f.etaLabel);
    setText("track-eta-val", f.eta);
    const barEl = document.getElementById("track-progress-bar");
    if (barEl) barEl.style.width = `${pct}%`;
  }

  function renderTrackDetails(p) {
    const now = Date.now();
    setText("track-flight-code", p.flightNo);
    setText("track-route-heading", `${p.fromCity} → ${p.toCity}`);
    setText("track-from", p.fromCode);
    setText("track-to", p.toCode);
    setText("track-aircraft", p.aircraft);
    setText("track-aircraft-sub", `Operated by ${p.airline}`);
    const img = document.getElementById("track-aircraft-img");
    if (img) {
      img.src = safeFleetImg(p.imageSrc);
      img.alt = `${p.airline} ${p.aircraft}`;
    }
    const events = [
      { label: `Boarding at gate ${p.gate}`, time: p.boardingTime, at: p.depAt - 40 * 60000 },
      { label: `Departs ${p.fromCity}`, time: `${core.formatDate(p.date)} · ${p.depTime}`, at: p.depAt },
      { label: `Arrives ${p.toCity}`, time: arrivalLabel(p.arrTime, p.arrDay), at: p.arrAt }
    ];
    const timeline = document.getElementById("track-timeline");
    if (timeline) {
      timeline.innerHTML = events
        .map(
          (ev) => `
        <div class="flex items-center justify-between gap-3">
          <div class="flex items-center gap-3">
            <span class="w-2.5 h-2.5 rounded-full shrink-0 ${ev.at <= now ? "bg-emerald-500" : "bg-slate-400"}"></span>
            <span class="text-xs font-semibold text-white">${escapeHtml(ev.label)}</span>
          </div>
          <span class="font-telemetry-mono text-[11px] text-slate-400">${escapeHtml(ev.time)}</span>
        </div>`
        )
        .join("");
    }
  }

  function updateLiveRadarFrame(ts) {
    const trackView = document.getElementById("view-track");
    if (!trackView || trackView.classList.contains("hidden") || !radarTrip) {
      radarRafId = null;
      return;
    }

    const now = typeof ts === "number" ? ts : performance.now();
    const t = core.tripStatus(radarTrip).progress;
    // Quadratic Bezier point between (35,170), control (230,35), (425,170)
    const mt = 1 - t;
    const x = mt * mt * 35 + 2 * mt * t * 230 + t * t * 425;
    const y = mt * mt * 170 + 2 * mt * t * 35 + t * t * 170;

    // Tangent angle so the jet points forward along the great-circle path
    const dx = 2 * mt * (230 - 35) + 2 * t * (425 - 230);
    const dy = 2 * mt * (35 - 170) + 2 * t * (170 - 35);
    const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;

    const planeGroup = document.getElementById("radar-plane-group");
    if (planeGroup) planeGroup.setAttribute("transform", `translate(${x.toFixed(2)}, ${y.toFixed(2)})`);

    const craftEl = document.getElementById("radar-plane-craft");
    if (craftEl) craftEl.setAttribute("transform", `rotate(${angleDeg.toFixed(2)})`);

    // 3D Gyroscope Rings & Polyhedral Wireframe Cage around the aircraft
    const ring1 = document.getElementById("radar-ring-1");
    const ring2 = document.getElementById("radar-ring-2");
    const ring3 = document.getElementById("radar-ring-3");
    const cage = document.getElementById("radar-3d-cage");
    const sec = now * 0.001;
    if (ring1) {
      const ry1 = 6 + Math.abs(Math.sin(sec * 1.15)) * 12;
      ring1.setAttribute("ry", ry1.toFixed(2));
      ring1.setAttribute("transform", `rotate(${(-24 + sec * 28).toFixed(1)})`);
    }
    if (ring2) {
      const ry2 = 6 + Math.abs(Math.cos(sec * 0.95)) * 12;
      ring2.setAttribute("ry", ry2.toFixed(2));
      ring2.setAttribute("transform", `rotate(${(34 - sec * 22).toFixed(1)})`);
    }
    if (ring3) {
      const rx3 = 7 + Math.abs(Math.sin(sec * 1.35)) * 13;
      ring3.setAttribute("rx", rx3.toFixed(2));
      ring3.setAttribute("transform", `rotate(${(sec * 18).toFixed(1)})`);
    }
    if (cage) {
      const tiltScaleX = (0.78 + 0.22 * Math.cos(sec * 1.3)).toFixed(3);
      cage.setAttribute("transform", `rotate(${(sec * 16).toFixed(1)}) scale(${tiltScaleX}, 1)`);
    }

    const progressArc = document.getElementById("radar-progress-arc");
    if (progressArc) {
      const cx = (1 - t) * 35 + t * 230;
      const cy = (1 - t) * 170 + t * 35;
      progressArc.setAttribute("d", `M 35 170 Q ${cx.toFixed(2)} ${cy.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)}`);
    }

    if (!lastTelemetryUpdateTs || now - lastTelemetryUpdateTs >= 1000) {
      lastTelemetryUpdateTs = now;
      renderRadarTelemetry(radarTrip);
    }

    radarRafId = requestAnimationFrame(updateLiveRadarFrame);
  }

  function startRadarLoop() {
    radarTrip = activeTrip();
    if (!radarTrip) return;
    renderTrackDetails(radarTrip);
    renderRadarTelemetry(radarTrip);
    if (radarRafId) return;
    radarRafId = requestAnimationFrame(updateLiveRadarFrame);
  }

  // ================= VIEW 5 (SCREEN 15): YOUR BAG =================
  function bagSteps(p) {
    const at = (mins) => core.localParts(p.depAt - mins * 60000, getAirport(p.fromCode).tz).time;
    return [
      { title: "You hand it in", sub: `Bag counter in ${p.fromCity}, before ${at(60)}`, time: "", scan: "" },
      { title: "The airline takes it", sub: "Staff weigh it and put the tag on", time: `about ${at(120)}`, scan: "Hand in the bag", headline: "The airline has your bag", todo: "Nothing to do. Go through security to your gate." },
      { title: "Security check", sub: "Your bag is X-rayed and sorted", time: `about ${at(95)}`, scan: "Pass the security check", headline: "Your bag passed the security check", todo: "Nothing to do. It is on its way to your plane." },
      { title: "Loaded on your plane", sub: `Flight ${p.flightNo}`, time: `about ${at(30)}`, scan: "Load it on the plane", headline: "Your bag is on the plane", todo: `Nothing to do until you land in ${p.toCity}.` },
      { title: `You collect it at belt ${p.belt}`, sub: `Baggage hall, ${p.toCity} arrivals`, time: `after ${arrivalLabel(p.arrTime, p.arrDay)}`, scan: "Bring it to the belt", headline: `Your bag is at belt ${p.belt}`, todo: `Pick it up in ${p.toCity} arrivals. Check that the tag number matches yours.` }
    ];
  }

  function renderBagScanTimeline() {
    const p = activeTrip();
    const box = document.getElementById("bag-now");
    if (!box || !p) return;
    const hasBag = Boolean(p.bagTag);
    ["bag-steps-card", "bag-demo"].forEach((id) => { document.getElementById(id).style.display = hasBag ? "" : "none"; });
    if (!hasBag) {
      box.innerHTML = `
        <section class="app-card ui-card bag-now">
          <span class="bag-icon">${icon("backpack")}</span>
          <div><h3>You only have a cabin bag</h3><p>Your ${escapeHtml(p.fare)} fare has no checked bag. Keep your cabin bag with you and take it on the plane. There is nothing to hand in or track.</p></div>
        </section>`;
      return;
    }

    const steps = bagSteps(p);
    const last = steps.length - 1;
    const idx = Math.min(p.scanStep || 0, last);
    const closesAt = p.depAt - 60 * 60000;
    const closes = core.localParts(closesAt, getAirport(p.fromCode).tz);
    const state = idx > 0
      ? { title: steps[idx].headline, text: steps[idx].todo }
      : Date.now() < closesAt
      ? { title: "Your bag is still with you", text: `Hand it in at the bag counter in ${p.fromCity} before ${closes.time} on ${core.formatDate(closes.date)}. We track it from there.` }
      : { title: "Your bag was not handed in", text: `Bag drop for this flight closed at ${closes.time}.` };
    box.innerHTML = `
      <section class="app-card ui-card bag-now ${idx === last ? "is-ready" : ""}">
        <span class="bag-icon">${icon("luggage")}</span>
        <div>
          <h3>${escapeHtml(state.title)}</h3>
          <p>${escapeHtml(state.text)}</p>
          <dl><div><dt>Tag number</dt><dd>${escapeHtml(p.bagTag)}</dd></div><div><dt>You may bring</dt><dd>${escapeHtml(p.bagText)}${p.travellers > 1 ? " each" : ""}</dd></div></dl>
        </div>
      </section>`;

    // Step 0 is yours to do; each later step is done once its scan has happened.
    document.getElementById("bag-scan-timeline").innerHTML = steps
      .map((step, i) => {
        const done = idx > 0 && i <= idx && !(i === last);
        const now = idx === 0 ? i === 0 : i === idx + 1 || (idx === last && i === last);
        const note = done ? "Done" : now ? (i === 0 ? "Your turn" : i === last && idx === last ? "Ready for you" : "Next") : step.time;
        return `
        <li class="${done ? "is-done" : now ? "is-now" : ""}">
          <span class="plan-mark">${done ? icon("check") : i + 1}</span>
          <span class="plan-text"><strong>${escapeHtml(step.title)}</strong><small>${escapeHtml(step.sub)}</small></span>
          <span class="plan-state">${escapeHtml(note)}</span>
        </li>`;
      })
      .join("");
    setText("bag-simulate-scan-btn", idx === last ? "Start again" : `Demo: ${steps[idx + 1].scan.toLowerCase()}`);
  }

  document.getElementById("bag-simulate-scan-btn")?.addEventListener("click", async (e) => {
    const trip = activeTrip();
    if (!trip || !trip.bagTag) return;
    const button = e.currentTarget;
    button.disabled = true;
    await save(tripPath(trip, "scan"));
    button.disabled = false;
    renderBagScanTimeline();
    document.getElementById("bag-now")?.scrollIntoView({ block: "center", behavior: "smooth" });
  });

  // ================= VIEW 6 (SCREEN 16): AIRPORT WAYFINDING =================
  // Schiphol has a drawn map; other airports show the same steps without one.
  function airportTabs(p) {
    if (p.fromCode !== "AMS") {
      return {
        gate: [
          { title: "Departures hall", meta: "Bag drop closes 60 min before departure", color: "bg-[#246bfd]" },
          { title: "Security", meta: "Allow 30 min", color: "bg-[#246bfd]" },
          { title: `Gate ${p.gate}`, meta: `Boards at ${p.boardingTime}`, color: "bg-emerald-500" }
        ],
        security: [{ title: "Security", meta: "Keep liquids and electronics at the top of your bag", color: "bg-[#246bfd]" }],
        amenities: [{ title: "Shops and food", meta: `After security, on the way to gate ${p.gate}`, color: "bg-amber-500" }]
      };
    }
    return {
      gate: [
        { title: "Departures hall 3", meta: "Start here", color: "bg-[#246bfd]" },
        { title: "Security lane C", meta: "4 min walk", color: "bg-[#246bfd]" },
        { title: "Passport control", meta: "3 min walk", color: "bg-[#246bfd]" },
        { title: `Gate ${p.gate}`, meta: "6 min walk · pier D", color: "bg-emerald-500" }
      ],
      security: [
        { title: "Security lane A", meta: "Standard", color: "bg-amber-500" },
        { title: "Security lane C", meta: "Closest to pier D", color: "bg-[#246bfd]" }
      ],
      amenities: [
        { title: "Lounge", meta: "4 min walk · pier D", color: "bg-amber-500" },
        { title: "Coffee", meta: "2 min walk · near gate D10", color: "bg-[#246bfd]" },
        { title: "Duty free", meta: "5 min walk · after passport control", color: "bg-cyan-500" }
      ]
    };
  }

  // The map is drawn for one gate; put the booked gate on it.
  const mapGateNodes = [];
  (function indexMapGate() {
    const map = document.getElementById("airport-map");
    if (!map) return;
    const walker = document.createTreeWalker(map, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      if (walker.currentNode.nodeValue.includes("D14")) mapGateNodes.push({ node: walker.currentNode, text: walker.currentNode.nodeValue });
    }
  })();

  function renderAirportView() {
    const p = activeTrip();
    if (!p) return;
    const apt = getAirport(p.fromCode);
    const boardAt = p.depAt - 40 * 60000;
    const atSchiphol = p.fromCode === "AMS";
    setText("airport-title", `${apt.city} ${apt.airport}`);
    setText("airport-gate-chip", `GATE ${p.gate}`);
    setText("airport-leave-label", Date.now() < boardAt ? "BOARDING IN" : "STATUS");
    setText("airport-leave-mins", Date.now() < boardAt ? core.countdown(boardAt - Date.now()) : core.tripStatus(p).label);
    const map = document.getElementById("airport-map");
    if (map) map.style.display = atSchiphol ? "" : "none";
    const ring = document.getElementById("airport-leave-mins")?.parentElement?.nextElementSibling;
    if (ring) ring.style.display = atSchiphol ? "" : "none";
    mapGateNodes.forEach(({ node, text }) => { node.nodeValue = text.replace("D14", p.gate); });
    setText("airport-map-boards", `Boards ${p.boardingTime}`);
    setText("airport-step-gate", `Gate ${p.gate} · ${p.boardingTime}`);
    renderAirportTab("gate");
  }

  function renderAirportTab(tabKey = "gate") {
    document.querySelectorAll("#airport-subtabs button").forEach((btn) => {
      const active = btn.getAttribute("data-airport-tab") === tabKey;
      btn.className = active
        ? "py-2 rounded-xl text-xs font-bold bg-surface-elevated shadow-sm text-text-primary transition-all"
        : "py-2 rounded-xl text-xs font-semibold text-text-secondary hover:text-text-primary transition-all";
    });

    const zoneGate = document.getElementById("schiphol-zone-gate");
    const zoneSec = document.getElementById("schiphol-zone-security");
    const zonePier = document.getElementById("schiphol-zone-pier");
    const highlightMap = {
      gate: [zoneGate, zonePier],
      security: [zoneSec],
      amenities: [zonePier]
    };
    const activeZones = highlightMap[tabKey] || [];
    [zoneGate, zoneSec, zonePier].forEach((zoneEl) => {
      if (!zoneEl) return;
      const on = activeZones.includes(zoneEl);
      zoneEl.classList.toggle("is-highlighted", on);
      zoneEl.style.opacity = on ? "1" : "0.62";
    });

    const container = document.getElementById("airport-tab-content");
    if (!container) return;
    const trip = activeTrip();
    if (!trip) return;
    const rows = airportTabs(trip)[tabKey];
    container.innerHTML = rows
      .map(
        (r, i) => `
      <div class="flex items-start gap-3">
        ${tabKey === "gate" ? `<span class="plan-mark">${i + 1}</span>` : `<span class="w-2.5 h-2.5 rounded-full ${r.color} mt-1.5 shrink-0"></span>`}
        <div>
          <div class="text-sm font-bold text-text-primary">${escapeHtml(r.title)}</div>
          <div class="text-xs text-text-secondary mt-0.5">${escapeHtml(r.meta)}</div>
        </div>
      </div>`
      )
      .join("");
  }

  document.getElementById("airport-subtabs")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-airport-tab]");
    if (!btn) return;
    renderAirportTab(btn.getAttribute("data-airport-tab") || "gate");
  });

  // ================= VIEW 7 (SCREEN 17): ME PROFILE & GOLD LOYALTY =================
  function renderMeProfile() {
    const acc = typeof window.aerolinkGetCurrentAccount === "function" ? window.aerolinkGetCurrentAccount() : null;
    if (!acc) return;
    const fullName = acc.fullName;
    const memberNo = acc.memberNo || acc.id;
    const memberSince = acc.memberSince || String(new Date().getFullYear());
    const points = Number(acc.points) || 0;
    const { pct, nextLabel } = tierProgress(acc);
    const data = traveller();
    const flown = data.trips.filter((t) => t.arrAt <= Date.now());
    setText("me-tier-label", acc.tier || "MEMBER");
    setText("me-stat-km", flown.reduce((sum, t) => sum + core.distanceKm(t.fromCode, t.toCode), 0).toLocaleString("en-US"));
    setText("me-stat-airports", String(new Set(flown.flatMap((t) => [t.fromCode, t.toCode])).size));
    setText("me-benefits-count", `${memberBenefits(acc).length} active`);

    const nameEl = document.getElementById("me-fullname");
    const idEl = document.getElementById("me-member-id");
    const ptsEl = document.getElementById("me-points-count");
    const subEl = document.getElementById("me-points-sub");
    const pctEl = document.getElementById("me-tier-pct");
    const ringEl = document.getElementById("me-tier-ring");
    const flightsEl = document.getElementById("me-stat-flights");
    const prefsEl = document.getElementById("me-prefs-summary");

    if (nameEl) nameEl.textContent = fullName;
    if (idEl) idEl.textContent = `Member since ${memberSince} · ${memberNo}`;
    if (ptsEl) ptsEl.textContent = points.toLocaleString("en-US");
    if (subEl) subEl.textContent = `points · ${nextLabel}`;
    if (pctEl) pctEl.textContent = `${pct}%`;
    if (ringEl) ringEl.setAttribute("stroke-dashoffset", String(Math.round(201 * (1 - pct / 100))));
    if (flightsEl) flightsEl.textContent = String(flown.length);
    if (prefsEl) prefsEl.textContent = `${data.seatPref} · ${data.mealPref.toLowerCase()}`;
  }

  function memberBenefits(acc) {
    const list = ["Points on every booking", "Free economy seat choice on Flex and Comfort+", "Free seat changes in your cabin"];
    if (acc.tier === "GOLD" || acc.tier === "PLATINUM") list.unshift("€12 off every booking");
    return list;
  }

  document.getElementById("me-spend-points-btn")?.addEventListener("click", () => {
    const acc = typeof window.aerolinkGetCurrentAccount === "function" ? window.aerolinkGetCurrentAccount() : null;
    const pts = Number(acc?.points) || 0;
    openModal(
      "Spend AeroLink Points",
      `<div class="space-y-3">
        <div class="p-3 rounded-xl bg-surface-container-lowest text-xs flex justify-between">
          <span class="text-text-secondary">Available Balance</span>
          <strong class="text-text-primary">${pts.toLocaleString("en-US")} pts</strong>
        </div>
        <button type="button" data-redeem-pts="5000" data-redeem-label="€25 Wallet Credit" class="w-full p-3.5 rounded-2xl border border-border-hairline hover:border-primary flex justify-between items-center text-left">
          <div><div class="text-sm font-bold text-text-primary">€25 AeroLink Wallet Credit</div><div class="text-xs text-text-secondary">Instant top-up for any flight</div></div>
          <span class="font-telemetry-mono-bold text-xs text-primary">5,000 pts</span>
        </button>
      </div>`
    );

    document.querySelectorAll("[data-redeem-pts]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const cost = Number(btn.getAttribute("data-redeem-pts"));
        const label = btn.getAttribute("data-redeem-label");
        if (pts < cost) {
          showToast("Not enough points for this reward");
          return;
        }
        btn.disabled = true;
        const saved = await save("/api/me/redeem");
        btn.disabled = false;
        if (!saved) return;
        renderTripsHome();
        renderMeProfile();
        closeModal();
        showToast(`Redeemed ${label} (-${cost.toLocaleString("en-US")} pts)`);
      });
    });
  });

  document.querySelectorAll("[data-me-setting]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.getAttribute("data-me-setting");
      if (key === "passport") {
        openModal(
          "Passport and documents",
          `<p class="text-sm text-text-secondary leading-relaxed">AeroLink does not store passport details. Bring your passport or ID to the airport.</p>`
        );
      } else if (key === "payments") {
        openModal(
          "Payment methods",
          `<div class="space-y-3 text-xs">
            <div class="p-3.5 rounded-2xl bg-surface-container-lowest border border-border-hairline flex justify-between">
              <strong>AeroLink Wallet</strong><span>€${traveller().walletBalance.toFixed(2)}</span>
            </div>
            <p class="text-text-secondary">Checkout is a demo, so there is no card to add.</p>
          </div>`
        );
      } else if (key === "prefs") {
        openModal(
          "Seat & Meal Preferences",
          `<div class="space-y-3 text-xs">
            <div>
              <label class="block font-semibold mb-1">Seat Preference</label>
              <select id="modal-seat-pref" class="aero-input w-full rounded-xl px-3 py-2">
                <option ${traveller().seatPref === "Aisle" ? "selected" : ""}>Aisle</option>
                <option ${traveller().seatPref === "Window" ? "selected" : ""}>Window</option>
                <option ${traveller().seatPref === "Extra Legroom" ? "selected" : ""}>Extra Legroom</option>
              </select>
            </div>
            <div>
              <label class="block font-semibold mb-1">Meal Preference</label>
              <select id="modal-meal-pref" class="aero-input w-full rounded-xl px-3 py-2">
                <option ${traveller().mealPref === "Vegetarian" ? "selected" : ""}>Vegetarian</option>
                <option ${traveller().mealPref === "Standard" ? "selected" : ""}>Standard</option>
                <option ${traveller().mealPref === "Halal" ? "selected" : ""}>Halal</option>
                <option ${traveller().mealPref === "Gluten-free" ? "selected" : ""}>Gluten-free</option>
              </select>
            </div>
            <button id="modal-save-prefs" type="button" class="w-full py-2.5 rounded-xl bg-[#246bfd] text-white font-bold">Save Preferences</button>
          </div>`
        );
        document.getElementById("modal-save-prefs")?.addEventListener("click", async () => {
          const seatPref = document.getElementById("modal-seat-pref").value;
          const mealPref = document.getElementById("modal-meal-pref").value;
          if (!(await save("/api/me/preferences", { seatPref, mealPref }))) return;
          renderMeProfile();
          closeModal();
          showToast("Travel preferences updated");
        });
      } else if (key === "password") {
        openPasswordModal();
      } else if (key === "notifications") {
        openNotificationsModal();
      } else if (key === "benefits") {
        openModal(
          "Member benefits",
          `<ul class="space-y-2 text-sm text-text-secondary">${memberBenefits(getAccount())
            .map((b) => `<li class="flex items-center gap-2"><span class="material-symbols-outlined text-amber-500 text-sm">check_circle</span> ${escapeHtml(b)}</li>`)
            .join("")}</ul>`
        );
      }
    });
  });

  function openPasswordModal() {
    openModal(
      "Change password",
      `<form id="change-password-form" class="space-y-3 text-sm">
        <label class="block font-semibold text-text-primary" for="password-current">Current password</label>
        <input id="password-current" type="password" autocomplete="current-password" required class="aero-input w-full rounded-xl px-3.5 py-2.5" />
        <label class="block font-semibold text-text-primary" for="password-next">New password</label>
        <input id="password-next" type="password" autocomplete="new-password" required class="aero-input w-full rounded-xl px-3.5 py-2.5" />
        <p class="text-xs text-text-secondary">Use 8 or more characters with an uppercase letter and a number. Your other devices are signed out.</p>
        <p id="change-password-error" class="text-red-500" role="alert"></p>
        <button type="submit" class="w-full py-3 rounded-xl bg-[#246bfd] text-white font-semibold">Save password</button>
      </form>`
    );
    document.getElementById("change-password-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const button = e.target.querySelector("button");
      if (button.disabled) return;
      button.disabled = true;
      try {
        await window.aerolinkApi.post("/api/me/password", {
          current: document.getElementById("password-current").value,
          next: document.getElementById("password-next").value
        });
        closeModal();
        showToast("Password changed");
      } catch (error) {
        const box = document.getElementById("change-password-error");
        if (box) box.textContent = error.message;
      }
      button.disabled = false;
    });
  }

  // ================= SYNC WITH AUTH & VIEW LIFECYCLE =================
  function renderView(viewKey) {
    renderTripBar(viewKey);
    if (viewKey === "trips") renderTripsHome();
    else if (viewKey === "book") {
      // Carry on where the booking was left; after a finished one, start a new search.
      const open = document.querySelector(".book-step:not(.hidden)")?.id.replace("book-step-", "");
      showBookStep(!open || open === "booked" ? "search" : open);
    }
    else if (viewKey === "seats") openActiveSeatView();
    else if (viewKey === "pass") renderBoardingPass();
    else if (viewKey === "track") startRadarLoop();
    else if (viewKey === "bags") renderBagScanTimeline();
    else if (viewKey === "airport") renderAirportView();
    else if (viewKey === "experience") renderPartnerFleetGalleries();
    else if (viewKey === "me") renderMeProfile();
  }

  function hydrateActiveView(e) {
    const defaultView = e?.detail?.defaultView;
    if (defaultView) {
      renderView(defaultView);
      return;
    }
    const visibleView = document.querySelector(".app-view:not(.hidden)");
    const idMap = {
      "view-trips": "trips",
      "view-book": "book",
      "view-seats": "seats",
      "view-pass": "pass",
      "view-track": "track",
      "view-bags": "bags",
      "view-airport": "airport",
      "view-experience": "experience",
      "view-me": "me"
    };
    const key = visibleView ? idMap[visibleView.id] : "";
    if (key) renderView(key);
  }

  window.addEventListener("aerolink-auth-login", (e) => {
    renderNotifBadges();
    hydrateActiveView(e);
  });
  window.addEventListener("aerolink-airlines-updated", () => {
    renderPartnerFleetGalleries();
    const bookResultsEl = document.getElementById("book-step-results");
    if (bookResultsEl && !bookResultsEl.classList.contains("hidden")) renderResultsStep();
  });
  window.addEventListener("aerolink-view-change", (e) => {
    renderView(e.detail?.view);
  });

  // ================= HOOKS FOR THE WEBSITE AND LOGIN =================
  // Screens that describe a booked flight need one. Without it, show Trips and say why.
  window.aerolinkViewGuard = (view) => {
    if (!["seats", "airport", "pass", "track", "bags"].includes(view) || activeTrip()) return view;
    showToast("Book a flight first. Then you can open this for your trip.");
    return "trips";
  };

  // Continue what the visitor was doing on the website before logging in.
  window.aerolinkApplyIntent = (intent) => {
    const q = intent.search;
    if (q) {
      const codes = DESTINATIONS.map((d) => d.code);
      if (codes.includes(q.from) && codes.includes(q.to) && q.from !== q.to) {
        APP_STATE.fromCode = q.from;
        APP_STATE.toCode = q.to;
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(q.date)) selectDate(q.date);
      APP_STATE.travellers = Math.min(6, Math.max(1, Number(q.travellers) || 1));
      window.aerolinkSwitchView("book");
      showBookStep("results");
    } else if (intent.view) {
      window.aerolinkSwitchView(intent.view);
    }
  };

  // Read-only booking facts for the public website.
  window.aerolinkBooking = {
    destinations: DESTINATIONS,
    minDate: MIN_DATE,
    maxDate: MAX_DATE,
    defaultDate: DEFAULT_DATE,
    formatDate: core.formatDate,
    durationLabel: core.durationLabel,
    safeImage: safeFleetImg,
    dateFare: (from, to, iso) => core.dateFare(from, to, iso, "Eco", getAirlineList()),
    lowestFare: (from, to, days) => {
      const airlines = getAirlineList();
      let best = null;
      for (let i = 0; i < days; i++) {
        const date = core.addDays(MIN_DATE, i);
        const fare = core.dateFare(from, to, date, "Eco", airlines);
        if (!best || fare < best.fare) best = { date, fare };
      }
      return best;
    }
  };

  // Hydrate active view immediately if already logged in on boot
  if (getAccount()) renderNotifBadges();
  hydrateActiveView();
})();
