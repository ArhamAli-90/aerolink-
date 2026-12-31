/**
 * World time: a small dial fixed to the corner of every page. The ring is one 24-hour day with
 * the daylight hours lit, and a plane flies around it at the city's local time.
 * Opening it shows every city as a plane crossing the same sky, from midnight to midnight.
 */
(function initWorldClock() {
  "use strict";

  const CITIES = [
    { name: "Amsterdam", tz: "Europe/Amsterdam" },
    { name: "New York", tz: "America/New_York" },
    { name: "Toronto", tz: "America/Toronto" },
    { name: "Dubai", tz: "Asia/Dubai" },
    { name: "Riyadh", tz: "Asia/Riyadh" },
    { name: "Karachi", tz: "Asia/Karachi" }
  ].map((city) => ({
    ...city,
    format: new Intl.DateTimeFormat("en-GB", { timeZone: city.tz, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
  }));
  const PLANE = '<svg aria-hidden="true" viewBox="0 0 24 24"><path fill="currentColor" d="M21 12c0-.8-.7-1.5-1.5-1.5H14L9 3H7l2.500 7.500H5L3.300 8.200H2L3 12l-1 3.800h1.300L5 13.500h4.500L7 21h2l5-7.500h5.500c.8 0 1.500-.7 1.500-1.500z"/></svg>';
  const digit = () => `<span class="wc-digit"><span>${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<i>${n}</i>`).join("")}</span></span>`;
  const time = () => `<span class="wc-time" aria-hidden="true">${digit()}${digit()}<b>:</b>${digit()}${digit()}</span>`;

  const root = document.createElement("aside");
  root.id = "world-clock";
  root.setAttribute("aria-label", "World time");
  root.innerHTML = `
    <div class="wc-panel" id="wc-panel" hidden>
      <div class="wc-head"><strong>World time</strong><span>midnight to midnight</span></div>
      <ul class="wc-sky">${CITIES.map((c) => `
        <li><span class="wc-city">${c.name}<small></small></span>
          <span class="wc-lane"><span class="wc-plane">${PLANE}</span></span>${time()}<span class="wc-sr"></span></li>`).join("")}
      </ul>
      <div class="wc-scale" aria-hidden="true"><span>00</span><span>06</span><span>12</span><span>18</span><span>24</span></div>
    </div>
    <button class="wc-button" type="button" aria-expanded="false" aria-controls="wc-panel" aria-label="World time">
      <span class="wc-dial"><span class="wc-orbit">${PLANE}</span></span>
      <span class="wc-now">${time()}<span class="wc-name"></span></span>
    </button>`;
  document.body.append(root);

  const panel = root.querySelector(".wc-panel");
  const button = root.querySelector(".wc-button");
  const rows = [...root.querySelectorAll(".wc-sky li")];
  let shown = 0;

  function localTime(city, now) {
    const parts = Object.fromEntries(city.format.formatToParts(now).map((p) => [p.type, p.value]));
    return { digits: parts.hour + parts.minute, day: parts.weekday, share: (Number(parts.hour) * 60 + Number(parts.minute)) / 1440 };
  }

  // Each digit is a strip of 0-9 that rolls to the new number.
  function setTime(el, digits) {
    el.querySelectorAll(".wc-digit > span").forEach((strip, i) => strip.style.setProperty("--n", digits[i]));
  }

  function draw() {
    const now = new Date();
    const city = CITIES[shown];
    const t = localTime(city, now);
    setTime(button, t.digits);
    root.querySelector(".wc-name").textContent = city.name;
    root.querySelector(".wc-dial").style.setProperty("--share", t.share);
    if (panel.hidden) return;
    rows.forEach((row, i) => {
      const local = localTime(CITIES[i], now);
      setTime(row, local.digits);
      row.style.setProperty("--share", local.share);
      row.querySelector("small").textContent = local.day;
      row.querySelector(".wc-sr").textContent = `${local.digits.slice(0, 2)}:${local.digits.slice(2)}`;
    });
  }

  function toggle(open) {
    panel.hidden = !open;
    button.setAttribute("aria-expanded", String(open));
    root.classList.toggle("is-open", open);
    draw();
  }

  button.addEventListener("click", () => toggle(panel.hidden));
  document.addEventListener("click", (e) => {
    if (!panel.hidden && !root.contains(e.target)) toggle(false);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || panel.hidden) return;
    toggle(false);
    button.focus();
  });

  draw();
  let ticks = 0;
  setInterval(() => {
    if (document.hidden) return;
    ticks += 1;
    // The dial visits the next city every 6 seconds, unless someone is using it.
    if (ticks % 6 === 0 && panel.hidden && !root.matches(":hover, :focus-within")) shown = (shown + 1) % CITIES.length;
    draw();
  }, 1000);
})();
