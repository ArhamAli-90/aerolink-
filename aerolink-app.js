/**
 * AEROLINK Full Passenger & Booking Interactive Application Engine
 * Powers Splash sync, Trips Home, Multi-Step Flight Booking (Destinations, Date/Fare Bar Chart,
 * Flight Results, Fare Tiers, Interactive A320neo Seat Map, Review & Pay, Ticket Confirmation),
 * 3D Flippable Boarding Pass, Live Flight Radar, BagTrack Scan Simulator,
 * Airport Wayfinding, and Gold Loyalty Profile.
 */
(function initAerolinkApp() {
  "use strict";

  const DESTINATIONS = [
    { code: "AMS", city: "Amsterdam", airport: "Schiphol", duration: "Hub", mins: 135, baseFare: 148 },
    { code: "BCN", city: "Barcelona", airport: "El Prat", duration: "2h 15m", mins: 135, baseFare: 148 },
    { code: "LIS", city: "Lisbon", airport: "Humberto Delgado", duration: "2h 55m", mins: 175, baseFare: 162 },
    { code: "CDG", city: "Paris", airport: "Charles de Gaulle", duration: "1h 20m", mins: 80, baseFare: 112 },
    { code: "FCO", city: "Rome", airport: "Fiumicino", duration: "2h 30m", mins: 150, baseFare: 154 },
    { code: "JFK", city: "New York", airport: "John F. Kennedy", duration: "7h 55m", mins: 475, baseFare: 485 },
    { code: "CPH", city: "Copenhagen", airport: "Kastrup", duration: "1h 25m", mins: 85, baseFare: 119 },
    { code: "IST", city: "Istanbul", airport: "Istanbul Airport", duration: "3h 25m", mins: 205, baseFare: 184 },
    { code: "MAD", city: "Madrid", airport: "Barajas", duration: "2h 40m", mins: 160, baseFare: 152 },
    { code: "DUB", city: "Dublin", airport: "Dublin Airport", duration: "1h 40m", mins: 100, baseFare: 124 }
  ];

  // Exact September 2026 calendar fares from Screen 7 (Tues Sep 1 .. Wed Sep 30)
  const SEP_2026_FARES = [
    186, 164, 152, 148, 178, 132,
    126, 144, 158, 140, 148, 196, 204,
    138, 146, 150, 166, 172, 188,
    144, 131, 127, 139, 151, 163, 175,
    142, 136, 148, 155
  ];

  const SEAT_TAKEN = new Set([
    "6C", "6D", "7C", "7D", "8B", "8E", "9D", "9F",
    "10C", "10D", "11C", "11D", "12C", "12D", "12E",
    "13C", "13D", "14D", "14E", "15C", "15F", "16C", "16D",
    "17C", "17F", "18C", "18D", "19C", "19D", "20C", "20E"
  ]);

  const APP_STATE = {
    fromCode: "AMS",
    toCode: "BCN",
    pickerTarget: "to",
    selectedDay: 11,
    travellers: 1,
    cabin: "Eco",
    sortBy: "best",
    nonstopOnly: false,
    selectedFlight: null,
    selectedFareKey: "flex",
    selectedSeats: ["12A"],
    mealPref: "Vegetarian",
    seatPref: "Aisle",
    walletBalance: 64.0,
    scanStepIndex: 2, // 0=Checked in, 1=Screened, 2=On board (default in screenshot), 3=At belt 4
    upcomingTrips: [
      {
        id: "TRIP-907",
        pnr: "AX-7L9P02",
        fromCode: "LIS",
        fromCity: "Lisbon",
        toCode: "JFK",
        toCity: "New York",
        flightNo: "AX 907",
        dateLabel: "Thu 10 Sep",
        depTime: "09:15",
        arrTime: "12:10",
        gate: "B18",
        seat: "14A",
        fare: "Flex",
        paid: "€485",
        countdown: "12d"
      },
      {
        id: "TRIP-908",
        pnr: "AX-3M1Q84",
        fromCode: "JFK",
        fromCity: "New York",
        toCode: "AMS",
        toCity: "Amsterdam",
        flightNo: "AX 908",
        dateLabel: "Sun 20 Sep",
        depTime: "18:50",
        arrTime: "08:15",
        gate: "T4-22",
        seat: "09C",
        fare: "Comfort+",
        paid: "€620",
        countdown: ""
      }
    ],
    activePass: {
      pnr: "AX-8F2K19",
      fromCode: "AMS",
      fromCity: "Amsterdam",
      toCode: "BCN",
      toCity: "Barcelona",
      depTime: "07:20",
      arrTime: "09:35",
      boardingTime: "06:50",
      gate: "D14",
      seat: "12A",
      zone: "2",
      flightNum: "412",
      fare: "Flex",
      paid: "€213",
      dateLabel: "Fri 11 Sep 2026"
    },
    radarProgress: 46,
    notifications: [
      { id: 1, title: "Gate D14 Assigned", detail: "AX 412 boarding begins at 06:50 (13 min walk).", time: "4m ago", type: "info" },
      { id: 2, title: "Bag 0412 2481 Loaded", detail: "Loaded onto AX 412 hold 2 · heading to belt 4.", time: "19m ago", type: "ok" },
      { id: 3, title: "Price Drop Alert", detail: "Amsterdam → Lisbon fares dropped by €34 today.", time: "1h ago", type: "alert" }
    ]
  };

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function getAirport(code) {
    return DESTINATIONS.find((d) => d.code === code) || DESTINATIONS[0];
  }

  function formatDayLabel(day) {
    // Sep 1 2026 is Tuesday
    const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    const dow = weekdays[(1 + (day - 1)) % 7]; // 1->Tue(1), 7->Mon(0), 11->Fri(4)
    return `${dow} ${day} Sep`;
  }

  function getCabinMultiplier() {
    if (APP_STATE.cabin === "Prem") return 1.55;
    if (APP_STATE.cabin === "Biz") return 2.65;
    return 1;
  }

  function getScaledDayFare(day) {
    const raw = SEP_2026_FARES[Math.max(0, Math.min(29, day - 1))] || 148;
    const toApt = getAirport(APP_STATE.toCode);
    const routeDelta = toApt.baseFare - 148;
    return Math.max(89, Math.round((raw + routeDelta) * getCabinMultiplier()));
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
  function openNotificationsModal() {
    const html = `
      <div class="space-y-3">
        ${APP_STATE.notifications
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
    openModal("Flight & Bag Alerts", html);
  }

  document.getElementById("header-notif-btn")?.addEventListener("click", openNotificationsModal);
  document.getElementById("trips-notif-btn")?.addEventListener("click", openNotificationsModal);

  // ================= VIEW 1 (SCREEN 4): TRIPS HOME =================
  function renderTripsHome() {
    const acc = typeof window.aerolinkGetCurrentAccount === "function" ? window.aerolinkGetCurrentAccount() : null;
    const firstName = acc ? acc.fullName.split(/\s+/)[0] : "Sophia";
    const points = acc && typeof acc.points === "number" ? acc.points : 42180;
    const pct = Math.min(100, Math.round((points / 50380) * 100));
    const toPlatinum = Math.max(0, 50380 - points);

    const greetingEl = document.getElementById("trips-greeting");
    if (greetingEl) greetingEl.textContent = `Evening, ${firstName}`;

    const upcomingList = document.getElementById("trips-upcoming-list");
    const countEl = document.getElementById("trips-upcoming-count");
    if (countEl) countEl.textContent = `${APP_STATE.upcomingTrips.length} trips`;

    if (upcomingList) {
      upcomingList.innerHTML = APP_STATE.upcomingTrips
        .map(
          (trip) => `
        <button type="button" data-open-trip="${escapeHtml(trip.id)}" data-cursor-label="PASS" class="app-card app-card-interactive rounded-2xl p-4 flex items-center justify-between gap-3 text-left w-full">
          <div class="flex items-center gap-3.5 min-w-0">
            <div class="w-10 h-10 rounded-full bg-surface-container-lowest border border-border-hairline flex items-center justify-center text-text-secondary shrink-0">
              <span class="material-symbols-outlined text-[18px]">flight</span>
            </div>
            <div class="min-w-0">
              <div class="text-sm font-bold text-text-primary truncate">${escapeHtml(trip.fromCity)} → ${escapeHtml(trip.toCity)}</div>
              <div class="text-xs text-text-secondary truncate mt-0.5">${escapeHtml(trip.flightNo)} · ${escapeHtml(trip.dateLabel)} · ${escapeHtml(trip.depTime)}</div>
            </div>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            ${trip.countdown ? `<span class="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-bold text-[11px]">${escapeHtml(trip.countdown)}</span>` : ""}
            <span class="material-symbols-outlined text-text-secondary text-lg">chevron_right</span>
          </div>
        </button>`
        )
        .join("");
    }

    const ptsEl = document.getElementById("trips-points-text");
    const nextEl = document.getElementById("trips-points-next");
    const barEl = document.getElementById("trips-points-bar");
    if (ptsEl) ptsEl.textContent = `${points.toLocaleString("en-US")} points`;
    if (nextEl) nextEl.textContent = toPlatinum === 0 ? "Platinum unlocked!" : `${toPlatinum.toLocaleString("en-US")} to Platinum`;
    if (barEl) barEl.style.width = `${pct}%`;

    renderPartnerFleetGalleries();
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

    const tripsGrid = document.getElementById("trips-partner-fleet");
    if (tripsGrid && activeAirlines.length) {
      tripsGrid.innerHTML = activeAirlines
        .map(
          (air) => `
          <button class="app-card app-card-interactive rounded-2xl overflow-hidden text-left group" data-nav-view="book" type="button">
            <div class="aspect-[16/10] overflow-hidden relative">
              <img alt="${escapeHtml(air.name)} ${escapeHtml(air.aircraft)}" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" onerror="this.src='images/airlines/emirates-a380.jpg'" src="${escapeHtml(safeFleetImg(air.imageSrc))}" />
              <span class="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full ${escapeHtml(air.badgeBg || "bg-[#246bfd]/90")} text-white text-[10px] font-bold">${escapeHtml(air.badgeLabel)}</span>
            </div>
            <div class="p-3.5">
              <div class="text-sm font-bold text-text-primary truncate">${escapeHtml(air.name)}</div>
              <div class="text-xs text-text-secondary truncate mt-0.5">${escapeHtml(air.aircraft)} · ${escapeHtml(air.detail)}</div>
            </div>
          </button>`
        )
        .join("");
    }

    const expGrid = document.getElementById("experience-fleet-grid");
    if (expGrid && activeAirlines.length) {
      expGrid.innerHTML = activeAirlines
        .map(
          (air) => `
          <div class="app-card rounded-3xl overflow-hidden group reveal-on-scroll is-revealed">
            <div class="relative aspect-[16/10] overflow-hidden">
              <img alt="${escapeHtml(air.name)} ${escapeHtml(air.aircraft)}" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700" onerror="this.src='images/airlines/emirates-a380.jpg'" src="${escapeHtml(safeFleetImg(air.imageSrc))}" />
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

  document.getElementById("trips-live-flight-card")?.addEventListener("click", () => {
    if (typeof window.aerolinkSwitchView === "function") window.aerolinkSwitchView("track");
  });

  document.getElementById("trips-upcoming-list")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-open-trip]");
    if (!btn) return;
    const id = btn.getAttribute("data-open-trip");
    const trip = APP_STATE.upcomingTrips.find((t) => t.id === id);
    if (!trip) return;
    APP_STATE.activePass = {
      pnr: trip.pnr,
      fromCode: trip.fromCode,
      fromCity: trip.fromCity,
      toCode: trip.toCode,
      toCity: trip.toCity,
      depTime: trip.depTime,
      arrTime: trip.arrTime,
      boardingTime: "08:45",
      gate: trip.gate,
      seat: trip.seat,
      zone: "2",
      flightNum: trip.flightNo.replace(/\D+/g, "") || "907",
      fare: trip.fare,
      paid: trip.paid,
      dateLabel: trip.dateLabel
    };
    renderBoardingPass();
    if (typeof window.aerolinkSwitchView === "function") window.aerolinkSwitchView("pass");
  });

  // ================= VIEW 2 (SCREENS 5-12): MULTI-STEP BOOKING ENGINE =================
  function showBookStep(stepKey) {
    document.querySelectorAll(".book-step").forEach((el) => el.classList.add("hidden"));
    const target = document.getElementById(`book-step-${stepKey}`);
    if (target) {
      target.classList.remove("hidden");
      target.classList.add("view-enter");
    }

    if (stepKey === "search") renderSearchStep();
    if (stepKey === "destinations") renderDestinationsStep();
    if (stepKey === "dates") renderDatesStep();
    if (stepKey === "results") renderResultsStep();
    if (stepKey === "fare") renderFareStep();
    if (stepKey === "seat") renderSeatStep();
    if (stepKey === "pay") renderPayStep();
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
    if (arcDur) arcDur.textContent = `${toApt.duration === "Hub" ? fromApt.duration : toApt.duration} · DIRECT`;

    document.getElementById("book-date-display").textContent = `${formatDayLabel(APP_STATE.selectedDay)} 2026`;
    document.getElementById("book-date-from-price").textContent = `from €${getScaledDayFare(APP_STATE.selectedDay)}`;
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

  // Screen 6: Destinations Picker
  function renderDestinationsStep(filterQuery = "") {
    const titleEl = document.getElementById("dest-picker-title");
    if (titleEl) titleEl.textContent = APP_STATE.pickerTarget === "from" ? "Flying from" : "Flying to";

    const listEl = document.getElementById("dest-list-container");
    if (!listEl) return;
    const q = filterQuery.trim().toLowerCase();
    const filtered = DESTINATIONS.filter(
      (d) =>
        !q ||
        d.code.toLowerCase().includes(q) ||
        d.city.toLowerCase().includes(q) ||
        d.airport.toLowerCase().includes(q)
    );

    listEl.innerHTML =
      filtered.length === 0
        ? `<div class="p-6 text-center text-xs text-text-secondary">No destinations match "${escapeHtml(filterQuery)}".</div>`
        : filtered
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
            <span class="text-xs font-medium text-text-secondary">${escapeHtml(d.duration)}</span>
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
    const subtitle = document.getElementById("dates-route-subtitle");
    if (subtitle) subtitle.textContent = `${APP_STATE.fromCode} → ${APP_STATE.toCode} · September 2026`;

    const grid = document.getElementById("calendar-days-grid");
    if (grid) {
      // Sep 1 2026 is Tuesday -> 1 leading empty cell (Mon)
      let cells = `<div></div>`;
      for (let day = 1; day <= 30; day++) {
        const fare = getScaledDayFare(day);
        const isSelected = day === APP_STATE.selectedDay;
        const isCheapest = day === 7;

        const cls = isSelected
          ? "bg-[#246bfd] text-white shadow-md scale-[1.03]"
          : isCheapest
          ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30"
          : "hover:bg-surface-container-low text-text-primary";

        const subCls = isSelected ? "text-blue-100" : isCheapest ? "text-emerald-600 dark:text-emerald-400" : "text-text-secondary";
        cells += `
          <button type="button" data-cal-day="${day}" class="rounded-xl py-2 px-1 flex flex-col items-center justify-center transition-all ${cls}">
            <span class="text-xs sm:text-sm font-bold">${day}</span>
            <span class="text-[10px] ${subCls}">€${fare}</span>
          </button>`;
      }
      grid.innerHTML = cells;
    }

    const barsContainer = document.getElementById("fare-bars-container");
    if (barsContainer) {
      const fares = Array.from({ length: 30 }, (_, idx) => getScaledDayFare(idx + 1));
      const maxFare = Math.max(...fares);
      barsContainer.innerHTML = fares
        .map((fare, idx) => {
          const day = idx + 1;
          const pct = Math.max(20, Math.round((fare / maxFare) * 100));
          const isSelected = day === APP_STATE.selectedDay;
          const isCheapest = day === 7;
          const barColor = isSelected
            ? "bg-[#246bfd]"
            : isCheapest
            ? "bg-emerald-500"
            : "bg-slate-300 dark:bg-slate-700 hover:bg-primary/50";
          return `
            <div data-bar-day="${day}" style="height: ${pct}%; animation-delay: ${idx * 14}ms;" class="fare-chart-bar flex-1 rounded-t-md transition-colors ${barColor}" title="${formatDayLabel(day)} · €${fare}"></div>`;
        })
        .join("");
    }

    const activeFare = getScaledDayFare(APP_STATE.selectedDay);
    const activeLabel = formatDayLabel(APP_STATE.selectedDay);
    document.getElementById("fare-chart-price").textContent = `€${activeFare}`;
    document.getElementById("fare-chart-date").textContent = activeLabel;
    document.getElementById("dates-confirm-label").textContent = `Show ${activeLabel} flights`;
  }

  document.getElementById("calendar-days-grid")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-cal-day]");
    if (!btn) return;
    APP_STATE.selectedDay = Number(btn.getAttribute("data-cal-day")) || 11;
    renderDatesStep();
  });

  // Drag / Click / Hover scrub on Fare Bar Chart
  (function bindFareBarScrub() {
    const container = document.getElementById("fare-bars-container");
    if (!container) return;
    let dragging = false;

    function pickFromEvent(clientX) {
      const rect = container.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(0.999, (clientX - rect.left) / rect.width));
      const day = Math.floor(ratio * 30) + 1;
      if (day !== APP_STATE.selectedDay) {
        APP_STATE.selectedDay = day;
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

  document.getElementById("cheapest-day-tip")?.addEventListener("click", () => {
    APP_STATE.selectedDay = 7;
    renderDatesStep();
  });
  document.getElementById("dates-confirm-btn")?.addEventListener("click", () => showBookStep("results"));

  // Screen 8: Flight Results
  function getFlightsForSelection() {
    const base = getScaledDayFare(APP_STATE.selectedDay);
    const ratio = base / 148;
    const scale = (price) => Math.round(price * ratio);

    const baseFlights = [
      {
        id: "AX412",
        flightNo: "AX 412",
        airline: "KLM · AEROLINK",
        imageSrc: "images/airlines/klm-jet.jpg",
        aircraft: "A320neo",
        dep: "07:20",
        arr: "09:35",
        duration: "2h 15m",
        durationMins: 135,
        stops: "Nonstop",
        nonstop: true,
        badge: "Best value",
        badgeTone: "bg-blue-500/15 text-primary",
        status: "On time",
        statusTone: "text-emerald-600 dark:text-emerald-400",
        scarcity: "Only 6 left",
        price: scale(148),
        score: 1
      },
      {
        id: "AX118",
        flightNo: "AX 118",
        airline: "Emirates",
        imageSrc: "images/airlines/emirates-a380.jpg",
        aircraft: "A380-800",
        dep: "10:05",
        arr: "12:20",
        duration: "2h 15m",
        durationMins: 135,
        stops: "Nonstop",
        nonstop: true,
        badge: "",
        badgeTone: "",
        status: "On time",
        statusTone: "text-emerald-600 dark:text-emerald-400",
        scarcity: "",
        price: scale(176),
        score: 2
      },
      {
        id: "AX660",
        flightNo: "AX 660",
        airline: "Qatar Airways",
        imageSrc: "images/airlines/qatar-a350.jpg",
        aircraft: "A350-1000",
        dep: "13:40",
        arr: "17:55",
        duration: "4h 15m",
        durationMins: 255,
        stops: "1 stop · CDG",
        nonstop: false,
        badge: "Lowest fare",
        badgeTone: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
        status: "On time",
        statusTone: "text-emerald-600 dark:text-emerald-400",
        scarcity: "",
        price: scale(129),
        score: 4
      },
      {
        id: "AX226",
        flightNo: "AX 226",
        airline: "PIA · Pakistan Intl",
        imageSrc: "images/airlines/pia-777.jpg",
        aircraft: "Boeing 777",
        dep: "17:15",
        arr: "19:30",
        duration: "2h 15m",
        durationMins: 135,
        stops: "Nonstop",
        nonstop: true,
        badge: "",
        badgeTone: "",
        status: "Delayed 20m",
        statusTone: "text-amber-600 dark:text-amber-400",
        scarcity: "Only 3 left",
        price: scale(212),
        score: 5
      },
      {
        id: "AX884",
        flightNo: "AX 884",
        airline: "British Airways",
        imageSrc: "images/airlines/ba-747.jpg",
        aircraft: "Boeing 747",
        dep: "21:50",
        arr: "00:05",
        duration: "2h 15m",
        durationMins: 135,
        stops: "Nonstop",
        nonstop: true,
        badge: "Red-eye",
        badgeTone: "bg-surface-container-highest text-text-secondary",
        status: "On time",
        statusTone: "text-emerald-600 dark:text-emerald-400",
        scarcity: "",
        price: scale(118),
        score: 3
      }
    ];

    if (typeof window.aerolinkGetAirlines === "function") {
      const customActive = window.aerolinkGetAirlines().filter((a) => a && a.status === "ACTIVE" && !a.isCore);
      customActive.forEach((air, idx) => {
        baseFlights.push({
          id: air.id,
          flightNo: air.flightNo || `${air.code} ${300 + idx}`,
          airline: air.name,
          imageSrc: safeFleetImg(air.imageSrc),
          aircraft: air.aircraft,
          dep: "15:20",
          arr: "17:40",
          duration: "2h 20m",
          durationMins: 140,
          stops: "Nonstop",
          nonstop: true,
          badge: "New Partner",
          badgeTone: "bg-primary/15 text-primary",
          status: "On time",
          statusTone: "text-emerald-600 dark:text-emerald-400",
          scarcity: "",
          price: scale(Number(air.baseFare || 165)),
          score: 2.5 + idx * 0.1
        });
      });
    }

    return baseFlights;
  }

  function renderResultsStep() {
    const cabinName = APP_STATE.cabin === "Prem" ? "Premium" : APP_STATE.cabin === "Biz" ? "Business" : "Economy";
    document.getElementById("results-route-title").textContent = `${APP_STATE.fromCode} → ${APP_STATE.toCode}`;
    document.getElementById("results-route-subtitle").textContent = `${formatDayLabel(APP_STATE.selectedDay)} · ${APP_STATE.travellers} ${APP_STATE.travellers === 1 ? "traveller" : "travellers"} · ${cabinName}`;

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
            <div class="text-2xl font-extrabold text-text-primary">${escapeHtml(f.arr)}</div>
          </div>
        </div>

        <div class="flex items-end justify-between pt-3 border-t border-border-hairline">
          <div>
            <div class="text-xs font-semibold ${f.statusTone}">${escapeHtml(f.status)}</div>
            ${f.scarcity ? `<div class="text-[11px] font-semibold text-red-500 mt-0.5">${escapeHtml(f.scarcity)}</div>` : ""}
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
    showToast(APP_STATE.nonstopOnly ? "Showing nonstop flights only" : "Showing all flights");
    renderResultsStep();
  });

  document.getElementById("results-flights-list")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-select-flight]");
    if (!btn) return;
    const id = btn.getAttribute("data-select-flight");
    APP_STATE.selectedFlight = getFlightsForSelection().find((f) => f.id === id) || getFlightsForSelection()[0];
    showBookStep("fare");
  });

  // Screen 9: Choose Your Fare
  function getFareTiers() {
    const base = APP_STATE.selectedFlight ? APP_STATE.selectedFlight.price : 148;
    return [
      {
        key: "light",
        name: "Light",
        price: base,
        deltaLabel: `Base fare · 1,240 pts`,
        refundable: "Non-refundable",
        refundTone: "text-text-secondary",
        bagText: "Cabin bag only",
        perks: [
          { icon: "luggage", text: "Cabin bag only" },
          { icon: "airline_seat_recline_normal", text: "Seat at check-in" },
          { icon: "autorenew", text: "No changes" }
        ]
      },
      {
        key: "flex",
        name: "Flex",
        tag: "Most picked",
        price: base + 46,
        deltaLabel: `+€46 · 1,860 pts`,
        refundable: "Non-refundable",
        refundTone: "text-text-secondary",
        bagText: "1 × 23kg",
        perks: [
          { icon: "luggage", text: "1 checked bag 23kg" },
          { icon: "airline_seat_recline_normal", text: "Free seat choice" },
          { icon: "autorenew", text: "Free changes" }
        ]
      },
      {
        key: "comfort",
        name: "Comfort+",
        price: base + 120,
        deltaLabel: `+€120 · 2,480 pts`,
        refundable: "Refundable",
        refundTone: "text-emerald-600 dark:text-emerald-400",
        bagText: "2 × 23kg",
        perks: [
          { icon: "luggage", text: "2 checked bags 23kg" },
          { icon: "airline_seat_legroom_extra", text: "Extra legroom" },
          { icon: "autorenew", text: "Free changes" }
        ]
      },
      {
        key: "business",
        name: "Business",
        price: base + 364,
        deltaLabel: `+€364 · 3,720 pts`,
        refundable: "Refundable",
        refundTone: "text-emerald-600 dark:text-emerald-400",
        bagText: "2 × 32kg",
        perks: [
          { icon: "luggage", text: "2 bags 32kg" },
          { icon: "airline_seat_flat", text: "Lie-flat, 2-2" },
          { icon: "autorenew", text: "Free changes" }
        ]
      }
    ];
  }

  function renderFareStep() {
    const f = APP_STATE.selectedFlight || getFlightsForSelection()[0];
    document.getElementById("fare-flight-subtitle").textContent = `${f.flightNo} · ${f.dep} → ${f.arr} · ${f.duration}`;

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

    const activeTier = tiers.find((t) => t.key === APP_STATE.selectedFareKey) || tiers[1];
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

  // Screen 10: Interactive A320neo Seat Map (Rows 6-20)
  function getSeatPrice(row) {
    if (row <= 8) return 14;
    if (row === 11 || row === 12) return 22;
    if (row <= 17) return 6;
    return 0;
  }

  function renderSeatStep() {
    const f = APP_STATE.selectedFlight || getFlightsForSelection()[0];
    document.getElementById("seat-aircraft-subtitle").textContent = `${f.aircraft} · rows 6–20 · ${APP_STATE.cabin.toLowerCase()}`;

    const grid = document.getElementById("seat-map-grid");
    if (grid) {
      const cols = ["A", "B", "C", "D", "E", "F"];
      let html = `
        <div class="grid grid-cols-8 gap-1.5 text-center text-[10px] font-telemetry-mono text-text-secondary mb-2">
          <span></span><span>A</span><span>B</span><span>C</span><span></span><span>D</span><span>E</span><span>F</span>
        </div>`;

      for (let row = 6; row <= 20; row++) {
        if (row === 11 || row === 12) {
          html += `<div class="text-center font-telemetry-mono-bold text-[10px] text-primary py-2 tracking-widest">EXIT ROW · EXTRA LEGROOM</div>`;
        }
        const price = getSeatPrice(row);
        const isLegroom = row === 11 || row === 12;

        html += `<div class="grid grid-cols-8 gap-1.5 items-center mb-1.5">
          <span class="text-[11px] font-telemetry-mono text-text-secondary text-center">${row}</span>`;

        cols.forEach((col, cIdx) => {
          if (cIdx === 3) {
            html += `<span class="text-[10px] font-telemetry-mono text-text-secondary text-center">${price === 0 ? "Free" : "€" + price}</span>`;
          }
          const seatId = `${row}${col}`;
          const taken = SEAT_TAKEN.has(seatId);
          const mine = APP_STATE.selectedSeats.includes(seatId);

          if (taken) {
            html += `<div class="h-8 rounded-lg bg-slate-300 dark:bg-slate-700/80 text-slate-500 flex items-center justify-center text-[11px] font-bold select-none">${col}</div>`;
          } else if (mine) {
            html += `<button type="button" data-pick-seat="${seatId}" class="h-8 rounded-lg bg-[#246bfd] text-white flex items-center justify-center text-[11px] font-bold shadow-md seat-selected-pop">${col}</button>`;
          } else if (isLegroom) {
            html += `<button type="button" data-pick-seat="${seatId}" class="h-8 rounded-lg bg-blue-100 dark:bg-blue-900/45 border border-blue-300 dark:border-blue-600 text-blue-700 dark:text-blue-200 hover:bg-[#246bfd] hover:text-white flex items-center justify-center text-[11px] font-bold transition-colors">${col}</button>`;
          } else {
            html += `<button type="button" data-pick-seat="${seatId}" class="h-8 rounded-lg bg-surface-container-lowest border border-border-hairline text-text-primary hover:border-primary flex items-center justify-center text-[11px] font-bold transition-colors">${col}</button>`;
          }
        });

        html += `</div>`;
      }
      grid.innerHTML = html;
    }

    const needed = APP_STATE.travellers;
    const remaining = Math.max(0, needed - APP_STATE.selectedSeats.length);
    const labelEl = document.getElementById("seat-selected-label");
    const feeEl = document.getElementById("seat-fee-label");
    const ctaBtn = document.getElementById("seat-continue-pay");

    if (labelEl) labelEl.textContent = APP_STATE.selectedSeats.length ? APP_STATE.selectedSeats.join(", ") : "None yet";

    const seatIncluded = APP_STATE.selectedFareKey !== "light";
    const totalSeatCost = seatIncluded
      ? 0
      : APP_STATE.selectedSeats.reduce((sum, s) => sum + getSeatPrice(parseInt(s, 10)), 0);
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
    const preferred = ["12A", "12B", "11A", "11F", "10A", "14A"];
    APP_STATE.selectedSeats = [];
    for (const s of preferred) {
      if (!SEAT_TAKEN.has(s) && APP_STATE.selectedSeats.length < APP_STATE.travellers) {
        APP_STATE.selectedSeats.push(s);
      }
    }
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
    const tier = getFareTiers().find((t) => t.key === APP_STATE.selectedFareKey) || getFareTiers()[1];
    const fareTotal = tier.price * APP_STATE.travellers;
    const seatIncluded = APP_STATE.selectedFareKey !== "light";
    const seatFee = seatIncluded
      ? 0
      : APP_STATE.selectedSeats.reduce((sum, s) => sum + getSeatPrice(parseInt(s, 10)), 0);
    const taxes = 31 * APP_STATE.travellers;
    const discount = 12;
    const total = Math.max(0, fareTotal + seatFee + taxes - discount);
    return { tier, fareTotal, seatIncluded, seatFee, taxes, discount, total };
  }

  function renderPayStep() {
    const acc = typeof window.aerolinkGetCurrentAccount === "function" ? window.aerolinkGetCurrentAccount() : null;
    const fullName = acc ? acc.fullName : "Sophia Williams";
    const initials = fullName
      .split(/\s+/)
      .map((p) => p[0])
      .join("")
      .slice(0, 2)
      .toUpperCase();
    const pts = acc ? acc.points : 42180;

    const { tier, fareTotal, seatIncluded, seatFee, taxes, discount, total } = getPaymentBreakdown();

    document.getElementById("pay-pax-header").textContent = `PASSENGER 1 OF ${APP_STATE.travellers} ${APP_STATE.travellers === 1 ? "ADULT" : "ADULTS"}`;
    document.getElementById("pay-pax-initials").textContent = initials;
    document.getElementById("pay-pax-name").textContent = fullName;
    document.getElementById("pay-summary-seat").textContent = APP_STATE.selectedSeats.join(", ") || "12A";
    document.getElementById("pay-summary-bag").textContent = tier.bagText;
    document.getElementById("pay-wallet-sub").textContent = `€${APP_STATE.walletBalance.toFixed(2)} balance · ${pts.toLocaleString("en-US")} pts`;

    document.getElementById("pay-line-fare-label").textContent = `${tier.name} fare × ${APP_STATE.travellers}`;
    document.getElementById("pay-line-fare").textContent = `€${fareTotal}`;
    document.getElementById("pay-line-seat").textContent = seatIncluded ? "Included" : seatFee === 0 ? "Free" : `€${seatFee}`;
    document.getElementById("pay-total-amount").textContent = `€${total}`;
    document.getElementById("pay-confirm-btn").textContent = `Pay and confirm €${total}`;
  }

  document.getElementById("pay-confirm-btn")?.addEventListener("click", () => {
    const btn = document.getElementById("pay-confirm-btn");
    const { tier, total } = getPaymentBreakdown();
    const f = APP_STATE.selectedFlight || getFlightsForSelection()[0];
    const fromApt = getAirport(APP_STATE.fromCode);
    const toApt = getAirport(APP_STATE.toCode);
    const pnr = "AX-" + Math.random().toString(36).substring(2, 8).toUpperCase();
    const seat = APP_STATE.selectedSeats[0] || "12A";
    const dateShort = formatDayLabel(APP_STATE.selectedDay);

    if (btn) {
      btn.disabled = true;
      btn.textContent = "Confirming payment...";
    }

    setTimeout(() => {
      if (btn) btn.disabled = false;

      const acc = typeof window.aerolinkGetCurrentAccount === "function" ? window.aerolinkGetCurrentAccount() : null;
      const email = acc && acc.email ? acc.email : "sophia.w@mail.com";

      document.getElementById("booked-email-note").textContent = `Confirmation sent to ${email}. Check in opens 24 hours before departure.`;
      document.getElementById("booked-pnr").textContent = pnr;
      document.getElementById("booked-from-code").textContent = fromApt.code;
      document.getElementById("booked-from-city").textContent = fromApt.city;
      document.getElementById("booked-to-code").textContent = toApt.code;
      document.getElementById("booked-to-city").textContent = toApt.city;
      document.getElementById("booked-datetime").textContent = `${dateShort} 2026 · ${f.dep} · ${f.flightNo}`;
      document.getElementById("booked-seat").textContent = seat;
      document.getElementById("booked-fare").textContent = tier.name;
      document.getElementById("booked-paid").textContent = `€${total}`;
      document.getElementById("booked-seat-pill").textContent = `SEAT ${seat}`;

      // Save new booking into Upcoming Trips & Active Boarding Pass
      const newTrip = {
        id: "TRIP-" + Date.now(),
        pnr,
        fromCode: fromApt.code,
        fromCity: fromApt.city,
        toCode: toApt.code,
        toCity: toApt.city,
        flightNo: f.flightNo,
        dateLabel: dateShort,
        depTime: f.dep,
        arrTime: f.arr,
        gate: "D14",
        seat,
        fare: tier.name,
        paid: `€${total}`,
        countdown: "Upcoming"
      };
      APP_STATE.upcomingTrips.unshift(newTrip);
      APP_STATE.activePass = {
        pnr,
        fromCode: fromApt.code,
        fromCity: fromApt.city,
        toCode: toApt.code,
        toCity: toApt.city,
        depTime: f.dep,
        arrTime: f.arr,
        boardingTime: "06:50",
        gate: "D14",
        seat,
        zone: "2",
        flightNum: f.flightNo.replace(/\D+/g, "") || "412",
        fare: tier.name,
        paid: `€${total}`,
        dateLabel: `${dateShort} 2026`
      };

      // Award loyalty points
      if (typeof window.aerolinkUpdateAccountData === "function") {
        window.aerolinkUpdateAccountData((a) => {
          a.points = (a.points || 0) + 1860;
        });
      }

      renderTripsHome();
      renderBoardingPass();
      renderMeProfile();
      showBookStep("booked");
      showToast(`Booked ${fromApt.code} → ${toApt.code} · +1,860 points earned!`);
    }, 650);
  });

  document.getElementById("booked-view-pass-btn")?.addEventListener("click", () => {
    renderBoardingPass();
    window.aerolinkSwitchView("pass");
  });
  document.getElementById("booked-mytrips-btn")?.addEventListener("click", () => {
    showBookStep("search");
    window.aerolinkSwitchView("trips");
  });
  document.getElementById("booked-wallet-btn")?.addEventListener("click", () => {
    showToast("Boarding pass saved to AEROLINK Wallet");
  });

  // ================= VIEW 3 (SCREEN 13): BOARDING PASS (TAP TO FLIP) =================
  function renderBoardingPass() {
    const p = APP_STATE.activePass;
    const acc = typeof window.aerolinkGetCurrentAccount === "function" ? window.aerolinkGetCurrentAccount() : null;
    const parts = (acc ? acc.fullName : "Sophia Williams").trim().split(/\s+/);
    const upperName = parts.length > 1 ? `${parts[parts.length - 1].toUpperCase()} / ${parts[0].toUpperCase()}` : parts[0].toUpperCase();

    document.getElementById("pass-boarding-alert").textContent = `Boarding starts ${p.boardingTime} · gate ${p.gate}`;
    document.getElementById("pass-from").textContent = p.fromCode;
    document.getElementById("pass-dep-time").textContent = p.depTime;
    document.getElementById("pass-to").textContent = p.toCode;
    document.getElementById("pass-arr-time").textContent = p.arrTime;
    document.getElementById("pass-gate").textContent = p.gate;
    document.getElementById("pass-seat").textContent = p.seat;
    document.getElementById("pass-flight-num").textContent = p.flightNum;
    document.getElementById("pass-pax-upper").textContent = upperName;
    document.getElementById("pass-pnr-code").textContent = p.pnr;
  }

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
    const p = APP_STATE.activePass;
    showToast(`Pass ${p.pnr} (${p.fromCode} → ${p.toCode}) link copied!`);
  });

  // ================= VIEW 4 (SCREEN 14): LIVE 3D ORBITAL FLIGHT RADAR TRACKER =================
  let radarRafId = null;
  let lastRadarFrameTs = null;
  let lastTelemetryUpdateTs = 0;

  function renderRadarTelemetry(t) {
    const pct = Math.round(APP_STATE.radarProgress);
    const alt = 11278 + Math.round(Math.sin(t * Math.PI * 4) * 35);
    const spd = 842 + Math.round(Math.cos(t * Math.PI * 5) * 6);
    const minsLeft = Math.max(12, Math.round((1 - t) * 155));

    const pctEl = document.getElementById("track-progress-pct");
    const barEl = document.getElementById("track-progress-bar");
    const altEl = document.getElementById("track-alt-val");
    const spdEl = document.getElementById("track-spd-val");
    const etaEl = document.getElementById("track-eta-val");

    if (pctEl) pctEl.textContent = `${pct}%`;
    if (barEl) barEl.style.width = `${pct}%`;
    if (altEl) altEl.textContent = alt.toLocaleString("en-US");
    if (spdEl) spdEl.textContent = String(spd);
    if (etaEl) etaEl.textContent = `${minsLeft} min`;
  }

  function updateLiveRadarFrame(ts) {
    const trackView = document.getElementById("view-track");
    if (!trackView || trackView.classList.contains("hidden")) {
      radarRafId = null;
      lastRadarFrameTs = null;
      return;
    }

    const now = typeof ts === "number" ? ts : performance.now();
    const dtSec = lastRadarFrameTs ? Math.min(0.1, (now - lastRadarFrameTs) / 1000) : 0.016;
    lastRadarFrameTs = now;

    // Smooth continuous progression along great-circle arc
    APP_STATE.radarProgress += dtSec * 0.85;
    if (APP_STATE.radarProgress > 88) APP_STATE.radarProgress = 30;

    const t = APP_STATE.radarProgress / 100;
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
      renderRadarTelemetry(t);
    }

    radarRafId = requestAnimationFrame(updateLiveRadarFrame);
  }

  function startRadarLoop() {
    renderRadarTelemetry(APP_STATE.radarProgress / 100);
    if (radarRafId) return;
    lastRadarFrameTs = null;
    radarRafId = requestAnimationFrame(updateLiveRadarFrame);
  }

  // ================= VIEW 5 (SCREEN 15): YOUR BAG / BAGTRACK SCAN SIMULATOR =================
  const BAG_SCAN_STEPS = [
    { title: "Checked in at AMS", sub: "Bag accepted", time: "13:12 · desk 8", badge: "Checked in" },
    { title: "Screened and sorted", sub: "Cleared security", time: "13:28", badge: "Screened" },
    { title: "Loaded on AX 412", sub: "On your aircraft", time: "13:51 · hold 2", badge: "On board" },
    { title: "At Lisbon belt 4", sub: "Ready for pickup", time: "Est. 16:58", badge: "At belt 4" }
  ];

  function renderBagScanTimeline() {
    const container = document.getElementById("bag-scan-timeline");
    const pill = document.getElementById("bag-status-pill");
    const notice = document.getElementById("bag-arrival-notice");
    const idx = APP_STATE.scanStepIndex;

    if (pill) {
      const current = BAG_SCAN_STEPS[idx];
      pill.textContent = current.badge;
      pill.className =
        idx === 3
          ? "px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-bold text-xs"
          : "px-3 py-1 rounded-full bg-blue-500/12 text-primary font-bold text-xs";
    }

    if (notice) {
      notice.innerHTML =
        idx === 3
          ? `<span class="material-symbols-outlined text-base text-emerald-500 shrink-0 mt-0.5">check_circle</span>
             <span>Your bag has arrived at Belt 4 in Lisbon arrivals and is ready for pickup.</span>`
          : `<span class="material-symbols-outlined text-base text-primary shrink-0 mt-0.5">info</span>
             <span>Belt 4 in Lisbon arrivals. We will notify you the moment your bag reaches the belt.</span>`;
    }

    if (!container) return;
    container.innerHTML = BAG_SCAN_STEPS.map((step, i) => {
      const done = i < idx;
      const active = i === idx;
      const iconHtml = done
        ? `<span class="w-6 h-6 rounded-full bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0"><span class="material-symbols-outlined text-[15px]">check</span></span>`
        : active
        ? `<span class="w-6 h-6 rounded-full bg-[#246bfd] text-white ring-4 ring-[#246bfd]/20 flex items-center justify-center shrink-0 animate-pulse"><span class="w-2 h-2 rounded-full bg-white"></span></span>`
        : `<span class="w-6 h-6 rounded-full bg-surface-container-highest text-text-secondary flex items-center justify-center shrink-0"><span class="w-2 h-2 rounded-full bg-slate-400"></span></span>`;

      return `
        <div class="flex items-start justify-between gap-3 ${!done && !active ? "opacity-55" : ""}">
          <div class="flex items-start gap-3">
            ${iconHtml}
            <div>
              <div class="text-sm font-bold text-text-primary">${escapeHtml(step.title)}</div>
              <div class="text-xs text-text-secondary mt-0.5">${escapeHtml(step.sub)}</div>
            </div>
          </div>
          <span class="font-telemetry-mono text-[11px] text-text-secondary shrink-0">${escapeHtml(step.time)}</span>
        </div>`;
    }).join("");
  }

  document.getElementById("bag-simulate-scan-btn")?.addEventListener("click", () => {
    APP_STATE.scanStepIndex = (APP_STATE.scanStepIndex + 1) % BAG_SCAN_STEPS.length;
    renderBagScanTimeline();
    const step = BAG_SCAN_STEPS[APP_STATE.scanStepIndex];
    showToast(`Scan updated: ${step.title} (${step.badge})`);
  });

  document.getElementById("user-bag-lookup-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const query = (document.getElementById("user-bag-lookup-input")?.value || "").trim().toUpperCase();
    const resEl = document.getElementById("user-bag-lookup-result");
    if (!query || !resEl) return;
    const bags = typeof window.aerolinkGetBags === "function" ? window.aerolinkGetBags() : [];
    const match = bags.find((b) => b.bagId.toUpperCase() === query);
    if (!match) {
      resEl.innerHTML = `<div class="p-3 rounded-xl bg-red-500/10 text-red-500 text-xs font-telemetry-mono">No RFID tag found for "${escapeHtml(query)}". Try 0412 2481 or EK 784502.</div>`;
      return;
    }
    resEl.innerHTML = `
      <div class="p-3.5 rounded-2xl bg-surface-container-lowest border border-border-hairline flex items-center justify-between gap-3">
        <div>
          <div class="font-telemetry-mono-bold text-xs text-primary">${escapeHtml(match.bagId)} · ${escapeHtml(match.flight)} (${escapeHtml(match.route)})</div>
          <div class="text-xs text-text-secondary mt-0.5">${escapeHtml(match.note)}</div>
        </div>
        <span class="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-telemetry-mono-bold text-[10px]">${escapeHtml(match.securityState)}</span>
      </div>`;
  });

  // ================= VIEW 6 (SCREEN 16): AIRPORT WAYFINDING =================
  const AIRPORT_TABS = {
    gate: [
      { title: "Departures hall 3", meta: "You are here", color: "bg-[#246bfd]" },
      { title: "Security lane C", meta: "4 min walk · 12 min queue", color: "bg-[#246bfd]" },
      { title: "Passport control", meta: "3 min walk · no queue", color: "bg-[#246bfd]" },
      { title: "Gate D14", meta: "6 min walk · pier D", color: "bg-emerald-500" }
    ],
    security: [
      { title: "Security Lane A", meta: "Wait time: 18 min · Standard", color: "bg-amber-500" },
      { title: "Security Lane C (Recommended)", meta: "Wait time: 12 min · Fast CT scanners", color: "bg-[#246bfd]" },
      { title: "Gold Priority Lane", meta: "Wait time: 3 min · Included with Gold tier", color: "bg-emerald-500" }
    ],
    amenities: [
      { title: "AEROLINK Lounge Pier D", meta: "4 min walk · Open · Complimentary for Gold", color: "bg-amber-500" },
      { title: "Nordic Roasters Espresso", meta: "2 min walk · Near Gate D10", color: "bg-[#246bfd]" },
      { title: "Schiphol Duty Free Plaza", meta: "5 min walk · After Passport Control", color: "bg-cyan-500" }
    ]
  };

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
    const rows = AIRPORT_TABS[tabKey] || AIRPORT_TABS.gate;
    container.innerHTML = rows
      .map(
        (r) => `
      <div class="flex items-start gap-3">
        <span class="w-2.5 h-2.5 rounded-full ${r.color} mt-1.5 shrink-0"></span>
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
    const fullName = acc ? acc.fullName : "Sophia Williams";
    const memberNo = acc ? acc.memberNo || acc.id : "AX 4471 8820";
    const memberSince = acc ? acc.memberSince || "2019" : "2019";
    const points = acc && typeof acc.points === "number" ? acc.points : 42180;
    const pct = Math.min(100, Math.round((points / 50380) * 100));
    const toPlatinum = Math.max(0, 50380 - points);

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
    if (subEl) subEl.textContent = toPlatinum === 0 ? "Platinum Tier Achieved!" : `points · ${toPlatinum.toLocaleString("en-US")} more for Platinum before 31 Dec`;
    if (pctEl) pctEl.textContent = `${pct}%`;
    if (ringEl) ringEl.setAttribute("stroke-dashoffset", String(Math.round(201 * (1 - pct / 100))));
    if (flightsEl) flightsEl.textContent = String(32 + APP_STATE.upcomingTrips.length);
    if (prefsEl) prefsEl.textContent = `${APP_STATE.seatPref} · ${APP_STATE.mealPref.toLowerCase()}`;
  }

  document.getElementById("me-spend-points-btn")?.addEventListener("click", () => {
    const acc = typeof window.aerolinkGetCurrentAccount === "function" ? window.aerolinkGetCurrentAccount() : null;
    const pts = acc ? acc.points : 42180;
    openModal(
      "Spend AEROLINK Points",
      `<div class="space-y-3">
        <div class="p-3 rounded-xl bg-surface-container-lowest text-xs flex justify-between">
          <span class="text-text-secondary">Available Balance</span>
          <strong class="text-text-primary">${pts.toLocaleString("en-US")} pts</strong>
        </div>
        <button type="button" data-redeem-pts="2500" data-redeem-label="Pier D Lounge Pass" class="w-full p-3.5 rounded-2xl border border-border-hairline hover:border-primary flex justify-between items-center text-left">
          <div><div class="text-sm font-bold text-text-primary">Pier D Lounge Access</div><div class="text-xs text-text-secondary">Single-visit entry + shower</div></div>
          <span class="font-telemetry-mono-bold text-xs text-primary">2,500 pts</span>
        </button>
        <button type="button" data-redeem-pts="5000" data-redeem-label="€25 Wallet Credit" class="w-full p-3.5 rounded-2xl border border-border-hairline hover:border-primary flex justify-between items-center text-left">
          <div><div class="text-sm font-bold text-text-primary">€25 AEROLINK Wallet Credit</div><div class="text-xs text-text-secondary">Instant top-up for any flight</div></div>
          <span class="font-telemetry-mono-bold text-xs text-primary">5,000 pts</span>
        </button>
      </div>`
    );

    document.querySelectorAll("[data-redeem-pts]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const cost = Number(btn.getAttribute("data-redeem-pts"));
        const label = btn.getAttribute("data-redeem-label");
        if (pts < cost) {
          showToast("Not enough points for this reward");
          return;
        }
        if (typeof window.aerolinkUpdateAccountData === "function") {
          window.aerolinkUpdateAccountData((a) => {
            a.points = Math.max(0, (a.points || 0) - cost);
          });
        }
        if (cost === 5000) APP_STATE.walletBalance += 25;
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
          "Passport & Documents",
          `<div class="space-y-3 text-xs">
            <div class="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-between">
              <span class="font-bold text-emerald-600 dark:text-emerald-400">NL Passport NX4•••21</span>
              <span>Verified</span>
            </div>
            <p class="text-text-secondary">Expires 18 Aug 2031 · Biometric fast-track enabled.</p>
          </div>`
        );
      } else if (key === "payments") {
        openModal(
          "Saved Payment Methods",
          `<div class="space-y-3 text-xs">
            <div class="p-3.5 rounded-2xl bg-surface-container-lowest border border-border-hairline flex justify-between">
              <strong>Mastercard •••• 4291</strong><span>Default · 04/29</span>
            </div>
            <div class="p-3.5 rounded-2xl bg-surface-container-lowest border border-border-hairline flex justify-between">
              <strong>AEROLINK Wallet</strong><span>€${APP_STATE.walletBalance.toFixed(2)}</span>
            </div>
          </div>`
        );
      } else if (key === "prefs") {
        openModal(
          "Seat & Meal Preferences",
          `<div class="space-y-3 text-xs">
            <div>
              <label class="block font-semibold mb-1">Seat Preference</label>
              <select id="modal-seat-pref" class="aero-input w-full rounded-xl px-3 py-2">
                <option ${APP_STATE.seatPref === "Aisle" ? "selected" : ""}>Aisle</option>
                <option ${APP_STATE.seatPref === "Window" ? "selected" : ""}>Window</option>
                <option ${APP_STATE.seatPref === "Extra Legroom" ? "selected" : ""}>Extra Legroom</option>
              </select>
            </div>
            <div>
              <label class="block font-semibold mb-1">Meal Preference</label>
              <select id="modal-meal-pref" class="aero-input w-full rounded-xl px-3 py-2">
                <option ${APP_STATE.mealPref === "Vegetarian" ? "selected" : ""}>Vegetarian</option>
                <option ${APP_STATE.mealPref === "Standard" ? "selected" : ""}>Standard</option>
                <option ${APP_STATE.mealPref === "Halal" ? "selected" : ""}>Halal</option>
                <option ${APP_STATE.mealPref === "Gluten-free" ? "selected" : ""}>Gluten-free</option>
              </select>
            </div>
            <button id="modal-save-prefs" type="button" class="w-full py-2.5 rounded-xl bg-[#246bfd] text-white font-bold">Save Preferences</button>
          </div>`
        );
        document.getElementById("modal-save-prefs")?.addEventListener("click", () => {
          APP_STATE.seatPref = document.getElementById("modal-seat-pref")?.value || "Aisle";
          APP_STATE.mealPref = document.getElementById("modal-meal-pref")?.value || "Vegetarian";
          renderMeProfile();
          closeModal();
          showToast("Travel preferences updated");
        });
      } else if (key === "notifications") {
        openModal(
          "Notification Channels",
          `<div class="space-y-3 text-xs">
            <label class="flex items-center justify-between p-3 rounded-xl bg-surface-container-lowest"><span>Gate changes &amp; boarding alerts</span><input type="checkbox" checked /></label>
            <label class="flex items-center justify-between p-3 rounded-xl bg-surface-container-lowest"><span>Flight delay radar updates</span><input type="checkbox" checked /></label>
            <label class="flex items-center justify-between p-3 rounded-xl bg-surface-container-lowest"><span>Baggage belt arrival scans</span><input type="checkbox" checked /></label>
          </div>`
        );
      } else if (key === "benefits") {
        openModal(
          "AEROLINK Gold Benefits (6 Active)",
          `<ul class="space-y-2 text-xs text-text-secondary">
            <li class="flex items-center gap-2"><span class="material-symbols-outlined text-amber-500 text-sm">check_circle</span> Complimentary Gold Lounge access</li>
            <li class="flex items-center gap-2"><span class="material-symbols-outlined text-amber-500 text-sm">check_circle</span> Priority security &amp; Zone 2 boarding</li>
            <li class="flex items-center gap-2"><span class="material-symbols-outlined text-amber-500 text-sm">check_circle</span> Extra 23kg checked baggage</li>
            <li class="flex items-center gap-2"><span class="material-symbols-outlined text-amber-500 text-sm">check_circle</span> €12 instant Gold discount per booking</li>
            <li class="flex items-center gap-2"><span class="material-symbols-outlined text-amber-500 text-sm">check_circle</span> Free seat selection on Flex+ fares</li>
            <li class="flex items-center gap-2"><span class="material-symbols-outlined text-amber-500 text-sm">check_circle</span> 25% bonus points on every sector</li>
          </ul>`
        );
      }
    });
  });

  // ================= SYNC WITH AUTH & VIEW LIFECYCLE =================
  function hydrateAllViews() {
    renderTripsHome();
    renderSearchStep();
    renderBoardingPass();
    renderBagScanTimeline();
    renderAirportTab("gate");
    renderMeProfile();
    renderPartnerFleetGalleries();
    startRadarLoop();
  }

  window.addEventListener("aerolink-auth-login", hydrateAllViews);
  window.addEventListener("aerolink-airlines-updated", () => {
    renderPartnerFleetGalleries();
    const bookResultsEl = document.getElementById("book-step-results");
    if (bookResultsEl && !bookResultsEl.classList.contains("hidden")) renderResultsStep();
  });
  window.addEventListener("aerolink-view-change", (e) => {
    const v = e.detail?.view;
    if (v === "trips") renderTripsHome();
    if (v === "book") renderSearchStep();
    if (v === "pass") renderBoardingPass();
    if (v === "track") startRadarLoop();
    if (v === "bags") renderBagScanTimeline();
    if (v === "airport") renderAirportTab("gate");
    if (v === "experience") renderPartnerFleetGalleries();
    if (v === "me") renderMeProfile();
  });

  // Hydrate immediately if already logged in on boot
  hydrateAllViews();
})();
