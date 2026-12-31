/**
 * AeroLink public website: search form, destination fares and airline gallery.
 * Everything here works without an account. Anything that needs one calls
 * aerolinkRequireAuth(), which opens the login screen and resumes the action afterwards.
 */
(function initPublicSite() {
  "use strict";

  const booking = window.aerolinkBooking;
  const form = document.getElementById("site-search-form");
  if (!booking || !form) return;

  const HOME_AIRPORT = "AMS";
  const FEATURED = ["LIS", "BCN", "IST", "LHR", "DXB", "JFK", "KHI", "LHE"];
  const el = (id) => document.getElementById(id);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const fromSel = el("site-from");
  const toSel = el("site-to");
  const dateInput = el("site-date");
  const paxSel = el("site-pax");
  const note = el("site-search-note");

  const options = booking.destinations.map((d) => `<option value="${d.code}">${esc(d.city)} (${d.code})</option>`).join("");
  fromSel.innerHTML = options;
  toSel.innerHTML = options;
  fromSel.value = HOME_AIRPORT;
  toSel.value = "LIS";
  dateInput.min = booking.minDate;
  dateInput.max = booking.maxDate;
  dateInput.value = booking.defaultDate;
  // Refresh the custom dropdown labels created by script.js
  [fromSel, toSel].forEach((s) => s.dispatchEvent(new Event("change")));

  function setNote(text, isError) {
    note.textContent = text;
    note.classList.toggle("is-error", Boolean(isError));
  }

  function validate() {
    if (fromSel.value === toSel.value) return "Choose two different cities.";
    if (!dateInput.value) return "Choose a departure date.";
    if (dateInput.value < booking.minDate || dateInput.value > booking.maxDate) return "Choose a date from tomorrow up to 11 months ahead.";
    return "";
  }

  function updateNote() {
    const problem = validate();
    if (problem) return setNote(problem, true);
    const fare = booking.dateFare(fromSel.value, toSel.value, dateInput.value);
    setNote(`Economy from €${fare} per person on ${booking.formatDate(dateInput.value)}.`);
  }

  [fromSel, toSel, dateInput].forEach((s) => s.addEventListener("change", updateNote));
  updateNote();

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (validate()) return updateNote();
    window.aerolinkRequireAuth({
      view: "book",
      search: { from: fromSel.value, to: toSel.value, date: dateInput.value, travellers: Number(paxSel.value) }
    });
  });

  function renderRoutes() {
    el("site-routes").innerHTML = FEATURED.map((code) => {
      const d = booking.destinations.find((x) => x.code === code);
      const best = booking.lowestFare(HOME_AIRPORT, code, 30);
      return `<button class="site-route" data-route="${code}" data-date="${best.date}" type="button">
        <strong>${esc(d.city)}</strong><small>${esc(booking.durationLabel(HOME_AIRPORT, code))} · ${esc(booking.formatDate(best.date))}</small><span>from €${best.fare}</span>
      </button>`;
    }).join("");
  }
  renderRoutes();

  el("site-routes").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-route]");
    if (!btn) return;
    window.aerolinkRequireAuth({ view: "book", search: { from: HOME_AIRPORT, to: btn.dataset.route, date: btn.dataset.date, travellers: 1 } });
  });

  function renderFleet() {
    const airlines = window.aerolinkGetAirlines().filter((a) => a && a.status === "ACTIVE");
    el("site-fleet").innerHTML = airlines.map((a) => `
      <button class="site-plane" data-auth="login" data-intent-view="book" type="button">
        <img data-plane-img alt="${esc(a.name)} ${esc(a.aircraft)}" loading="lazy" src="${esc(booking.safeImage(a.imageSrc))}" />
        <strong>${esc(a.name)}</strong><small>${esc(a.aircraft)}</small>
      </button>`).join("");
  }
  renderFleet();
  // Paused or added airlines change what is on sale, so prices are drawn again.
  window.addEventListener("aerolink-airlines-updated", () => {
    renderFleet();
    renderRoutes();
    updateNote();
  });
})();
