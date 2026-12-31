// 1. LIGHT & DARK THEME SWITCHER (Defaults to crisp Light mode matching AEROLINK mobile/web UI; toggleable to Obsidian Dark)
(function initTheme() {
  const htmlEl = document.documentElement;
  const themeToggleBtn = document.getElementById("theme-toggle-btn");
  const themeThumb = document.getElementById("theme-thumb");
  const themeSun = document.getElementById("theme-icon-sun");
  const themeMoon = document.getElementById("theme-icon-moon");

  const savedTheme = localStorage.getItem("aerolink-theme") || "light";

  function applyTheme(theme) {
    if (theme === "dark") {
      htmlEl.classList.add("dark");
      if (themeThumb) {
        themeThumb.classList.remove("translate-x-6", "sm:translate-x-7", "translate-x-7");
        themeThumb.classList.add("translate-x-0");
      }
      if (themeSun) themeSun.classList.add("hidden");
      if (themeMoon) themeMoon.classList.remove("hidden");
    } else {
      htmlEl.classList.remove("dark");
      if (themeThumb) {
        themeThumb.classList.remove("translate-x-0");
        themeThumb.classList.add("translate-x-6", "sm:translate-x-7");
      }
      if (themeSun) themeSun.classList.remove("hidden");
      if (themeMoon) themeMoon.classList.add("hidden");
    }
    localStorage.setItem("aerolink-theme", theme);
    try {
      if (window.AndroidNative && typeof window.AndroidNative.setStatusBarTheme === "function") {
        window.AndroidNative.setStatusBarTheme(theme === "dark");
      }
    } catch (_) {}
    window.dispatchEvent(new CustomEvent("aerolink-theme-change", { detail: { theme } }));
  }

  window.aerolinkHandleAndroidBack = function () {
    const modal = document.getElementById("aero-modal-backdrop");
    if (modal && !modal.classList.contains("hidden")) {
      if (typeof window.aerolinkCloseModal === "function") window.aerolinkCloseModal();
      return "handled";
    }
    const appShell = document.getElementById("app-shell");
    if (appShell && !appShell.classList.contains("hidden")) {
      const activeView = document.querySelector(".app-view:not(.hidden)");
      const activeId = activeView ? activeView.id : "";
      if (activeId && activeId !== "view-trips" && activeId !== "admin-console" && activeId !== "security-console") {
        if (typeof window.aerolinkSwitchView === "function") {
          window.aerolinkSwitchView("trips", true);
          return "handled";
        }
      }
    }
    return "exit";
  };

  applyTheme(savedTheme);

  if (themeToggleBtn) {
    themeToggleBtn.addEventListener("click", () => {
      const nextTheme = htmlEl.classList.contains("dark") ? "light" : "dark";
      applyTheme(nextTheme);
    });
  }
})();

// 1B. CUSTOM ANIMATED JET POINTER & CONTRAIL AURA CURSOR (Desktop fine pointer)
(function initCustomCursor() {
  const isFinePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!isFinePointer || prefersReducedMotion) return;

  const layer = document.getElementById("aero-cursor-layer");
  const aura = document.getElementById("aero-cursor-aura");
  const plane = document.getElementById("aero-cursor-plane");
  const ibeam = document.getElementById("aero-cursor-ibeam");
  if (!layer || !aura || !plane || !ibeam) return;

  document.documentElement.classList.add("has-custom-cursor");
  document.body.classList.add("has-custom-cursor");

  let mouseX = window.innerWidth * 0.5;
  let mouseY = window.innerHeight * 0.5;
  let auraX = mouseX;
  let auraY = mouseY;
  let tiltDeg = 0;
  let targetTilt = 0;
  let isHover = false;
  let isDown = false;
  let visible = false;
  let rafActive = false;

  function setHoverMode(target) {
    if (!target || !(target instanceof Element)) return;
    const textEl = target.closest('input:not([type="checkbox"]):not([type="radio"]), textarea');
    const interactiveEl = target.closest('a, button, summary, [role="button"], label, select, input[type="checkbox"], input[type="radio"], [data-pick-seat], [data-cal-day], [data-bar-day]');

    const textMode = Boolean(textEl);
    isHover = !textMode && Boolean(interactiveEl);

    aura.classList.toggle("is-text", textMode);
    plane.classList.toggle("is-text", textMode);
    ibeam.classList.toggle("is-text", textMode);
    aura.classList.toggle("is-hover", isHover);
    plane.classList.toggle("is-hover", isHover);
  }

  function renderCursor() {
    auraX += (mouseX - auraX) * 0.19;
    auraY += (mouseY - auraY) * 0.19;
    tiltDeg += (targetTilt - tiltDeg) * 0.22;
    targetTilt *= 0.85;

    const scale = isDown ? 0.88 : isHover ? 1.12 : 1;
    plane.style.transform = `translate3d(${mouseX}px, ${mouseY}px, 0) rotate(${tiltDeg.toFixed(2)}deg) scale(${scale})`;
    aura.style.transform = `translate3d(${auraX}px, ${auraY}px, 0)`;
    ibeam.style.transform = `translate3d(${mouseX}px, ${mouseY}px, 0)`;

    if (
      Math.abs(mouseX - auraX) > 0.2 ||
      Math.abs(mouseY - auraY) > 0.2 ||
      Math.abs(tiltDeg) > 0.15
    ) {
      requestAnimationFrame(renderCursor);
    } else {
      rafActive = false;
    }
  }

  document.addEventListener("pointermove", (e) => {
    const dx = e.clientX - mouseX;
    mouseX = e.clientX;
    mouseY = e.clientY;
    targetTilt = Math.max(-14, Math.min(14, dx * 0.5));
    if (!visible) {
      visible = true;
      auraX = mouseX;
      auraY = mouseY;
      layer.classList.add("is-visible");
    }
    setHoverMode(e.target);
    if (!rafActive) {
      rafActive = true;
      requestAnimationFrame(renderCursor);
    }
  }, { passive: true });

  // Single pooled ripple node prevents DOM creation/GC flicker on rapid clicks
  const pooledRipple = document.createElement("span");
  pooledRipple.className = "aero-cursor-ripple";
  layer.appendChild(pooledRipple);

  document.addEventListener("pointerdown", (e) => {
    isDown = true;
    aura.classList.add("is-down");
    if (!rafActive) {
      rafActive = true;
      requestAnimationFrame(renderCursor);
    }
    pooledRipple.style.left = `${e.clientX}px`;
    pooledRipple.style.top = `${e.clientY}px`;
    pooledRipple.classList.remove("is-rippling");
    void pooledRipple.offsetWidth;
    pooledRipple.classList.add("is-rippling");
  }, { passive: true });

  document.addEventListener("pointerup", () => {
    isDown = false;
    aura.classList.remove("is-down");
    if (!rafActive) {
      rafActive = true;
      requestAnimationFrame(renderCursor);
    }
  }, { passive: true });

  document.addEventListener("mouseleave", () => {
    visible = false;
    layer.classList.remove("is-visible");
  });

  function syncCursorAtPointer() {
    requestAnimationFrame(() => {
      const el = document.elementFromPoint(mouseX, mouseY);
      if (el) setHoverMode(el);
    });
  }

  window.addEventListener("aerolink-view-change", syncCursorAtPointer);
  window.addEventListener("aerolink-auth-login", syncCursorAtPointer);
  window.addEventListener("aerolink-cursor-sync", syncCursorAtPointer);
})();

// 1B2. CUSTOM IN-DOM SELECT DROPDOWNS (Keeps Jet Cursor active inside Admin, Security, & Modal dropdowns)
(function initCustomSelects() {
  function closeAllMenus(exceptWrap) {
    document.querySelectorAll(".aero-select-wrap").forEach((wrap) => {
      if (wrap === exceptWrap) return;
      const menu = wrap.querySelector(".aero-select-menu");
      const chevron = wrap.querySelector(".aero-select-chevron");
      const trigger = wrap.querySelector(".aero-select-trigger");
      if (menu) menu.classList.add("hidden");
      if (chevron) chevron.style.transform = "rotate(0deg)";
      if (trigger) trigger.setAttribute("aria-expanded", "false");
    });
  }

  function enhanceSelect(select) {
    if (!select || select.dataset.aeroSelectBound === "1") return;
    select.dataset.aeroSelectBound = "1";

    const isFullWidth = select.classList.contains("w-full") || select.id === "admin-new-role" || select.id === "sec-inc-severity";
    const isCompact = select.id === "pay-meal-select" || select.id === "admin-audit-filter";

    const wrap = document.createElement("div");
    wrap.className = `aero-select-wrap ${isFullWidth ? "w-full" : "inline-block w-auto min-w-[130px]"}`;

    select.parentNode.insertBefore(wrap, select);
    select.classList.add("hidden");
    wrap.appendChild(select);

    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.setAttribute("aria-haspopup", "listbox");
    trigger.setAttribute("aria-expanded", "false");
    trigger.className = isCompact
      ? "aero-select-trigger w-full flex items-center justify-between gap-2 rounded-xl px-3 py-1.5 text-xs font-semibold aero-input text-left transition-all"
      : "aero-select-trigger w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-xs sm:text-sm font-telemetry-mono aero-input text-left transition-all";

    const labelSpan = document.createElement("span");
    labelSpan.className = "truncate";

    const chevron = document.createElement("span");
    chevron.className = "material-symbols-outlined text-base text-text-secondary aero-select-chevron transition-transform duration-200 shrink-0";
    chevron.textContent = "expand_more";

    trigger.appendChild(labelSpan);
    trigger.appendChild(chevron);
    wrap.appendChild(trigger);

    const menu = document.createElement("div");
    menu.className = "aero-select-menu hidden";
    menu.setAttribute("role", "listbox");
    wrap.appendChild(menu);

    function syncLabelAndOptions() {
      const opts = Array.from(select.options);
      const selectedOpt = opts[select.selectedIndex] || opts[0];
      labelSpan.textContent = selectedOpt ? selectedOpt.textContent : "";

      menu.textContent = "";
      opts.forEach((opt, idx) => {
        const active = idx === select.selectedIndex;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.setAttribute("role", "option");
        btn.setAttribute("aria-selected", String(active));
        btn.setAttribute("data-opt-index", String(idx));
        btn.className = `w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-left text-xs font-telemetry-mono transition-colors ${
          active
            ? "bg-[#246bfd] text-white font-bold"
            : "text-text-primary hover:bg-surface-container-low"
        }`;
        const span = document.createElement("span");
        span.className = "truncate";
        span.textContent = opt.textContent;
        btn.appendChild(span);
        if (active) {
          const chk = document.createElement("span");
          chk.className = "material-symbols-outlined text-[15px]";
          chk.textContent = "check";
          btn.appendChild(chk);
        }
        menu.appendChild(btn);
      });
    }

    syncLabelAndOptions();

    trigger.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = menu.classList.contains("hidden");
      closeAllMenus(wrap);
      if (willOpen) {
        syncLabelAndOptions();
        menu.classList.remove("hidden");
        chevron.style.transform = "rotate(180deg)";
        trigger.setAttribute("aria-expanded", "true");
      } else {
        menu.classList.add("hidden");
        chevron.style.transform = "rotate(0deg)";
        trigger.setAttribute("aria-expanded", "false");
      }
    });

    menu.addEventListener("click", (e) => {
      const optBtn = e.target.closest("[data-opt-index]");
      if (!optBtn) return;
      const idx = Number(optBtn.getAttribute("data-opt-index"));
      if (!Number.isNaN(idx) && select.options[idx]) {
        select.selectedIndex = idx;
        select.dispatchEvent(new Event("change", { bubbles: true }));
        syncLabelAndOptions();
      }
      menu.classList.add("hidden");
      chevron.style.transform = "rotate(0deg)";
      trigger.setAttribute("aria-expanded", "false");
    });

    select.addEventListener("change", syncLabelAndOptions);

    const form = select.closest("form");
    if (form) {
      form.addEventListener("reset", () => {
        queueMicrotask(syncLabelAndOptions);
      });
    }
  }

  function scanAndEnhance(root = document) {
    root.querySelectorAll("select").forEach(enhanceSelect);
  }

  scanAndEnhance(document);

  document.addEventListener("click", () => closeAllMenus(null));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeAllMenus(null);
  });

  // Also automatically enhance dynamically injected modal selects
  const modalBody = document.getElementById("aero-modal-body");
  if (modalBody && typeof MutationObserver === "function") {
    new MutationObserver(() => {
      if (modalBody.querySelector("select")) scanAndEnhance(modalBody);
    }).observe(modalBody, { childList: true, subtree: true });
  }
})();

// 1C. CINEMATIC CURSOR-BURST & 2D SKY SPLASH GATE (SCREEN 1)
(function initSplashGate() {
  const splash = document.getElementById("splash-gate");
  const fill = document.getElementById("splash-progress-fill");
  const skipBtn = document.getElementById("splash-skip-btn");
  const replayBtn = document.getElementById("replay-splash-btn");

  if (!splash) return;

  let splashRafId = null;
  let hideTimerId = null;

  if (fill) {
    fill.style.width = "100%";
    fill.style.transformOrigin = "left center";
    fill.style.transform = "scaleX(0)";
  }

  function dismissSplash(immediate = false) {
    if (splashRafId) {
      cancelAnimationFrame(splashRafId);
      splashRafId = null;
    }
    if (hideTimerId) {
      clearTimeout(hideTimerId);
      hideTimerId = null;
    }
    if (fill) fill.style.transform = "scaleX(1)";
    if (immediate) {
      splash.classList.add("hidden", "opacity-0", "pointer-events-none");
      window.dispatchEvent(new CustomEvent("aerolink-cursor-sync"));
      return;
    }
    splash.classList.add("opacity-0", "pointer-events-none");
    window.dispatchEvent(new CustomEvent("aerolink-cursor-sync"));
    hideTimerId = setTimeout(() => {
      splash.classList.add("hidden");
      hideTimerId = null;
      window.dispatchEvent(new CustomEvent("aerolink-cursor-sync"));
    }, 280);
  }

  function restartSplashAnimations() {
    const els = Array.from(
      splash.querySelectorAll(".splash-cursor-entry, .splash-sky-stage, .splash-logo-lift, .splash-title-rise")
    );
    els.forEach((el) => { el.style.animation = "none"; });
    void splash.offsetWidth;
    els.forEach((el) => { el.style.animation = ""; });
  }

  function playSplash(durationMs, isReplay = false) {
    if (splashRafId) {
      cancelAnimationFrame(splashRafId);
      splashRafId = null;
    }
    if (hideTimerId) {
      clearTimeout(hideTimerId);
      hideTimerId = null;
    }
    document.documentElement.classList.remove("aerolink-splash-seen");
    splash.classList.remove("hidden", "opacity-0", "pointer-events-none");
    if (isReplay) restartSplashAnimations();
    if (fill) fill.style.transform = "scaleX(0)";

    const startTs = performance.now();
    const totalMs = Math.max(durationMs, 400);

    function step(now) {
      const ratio = Math.min(1, (now - startTs) / totalMs);
      if (fill) fill.style.transform = `scaleX(${ratio.toFixed(4)})`;
      if (ratio >= 1) {
        dismissSplash(false);
        return;
      }
      splashRafId = requestAnimationFrame(step);
    }

    splashRafId = requestAnimationFrame(step);
  }

  if (skipBtn) skipBtn.addEventListener("click", () => dismissSplash(true));
  if (replayBtn) replayBtn.addEventListener("click", () => playSplash(1780, true));
  document.querySelectorAll(".js-replay-splash").forEach((el) => {
    el.addEventListener("click", () => playSplash(1780, true));
  });

  window.aerolinkReplaySplash = () => playSplash(1780, true);
  window.aerolinkDismissSplash = () => dismissSplash(true);

  // Play the opening once per browser session, so moving between pages is not delayed.
  if (document.documentElement.classList.contains("aerolink-splash-seen")) {
    dismissSplash(true);
  } else {
    playSplash(1780, false);
  }
  try {
    sessionStorage.setItem("aerolink_splash_seen", "1");
  } catch (_) {}
})();

// 3. 118-FRAME SCROLL-SYNCHRONIZED CINEMATIC AIRCRAFT & CLOUD CANVAS ENGINE
(function initScrollFrameSequence() {
  const TOTAL_FRAMES = 118;
  const LETTERBOX_CROP_Y = 36;

  const section = document.getElementById("hero-sequence");
  const canvas = document.getElementById("aero-scroll-canvas");
  if (!section || !canvas) return;

  const ctx = canvas.getContext("2d", { alpha: false });
  const heroIntro = document.getElementById("hero-intro");
  const scrollCue = document.getElementById("scroll-cue");

  const hudStatus = document.getElementById("hud-flight-status");
  const hudAltitude = document.getElementById("hud-altitude");
  const hudMach = document.getElementById("hud-mach");
  const hudFrameCounter = document.getElementById("hud-frame-counter");
  const hudPreloadStatus = document.getElementById("hud-preload-status");
  const progressTrack = document.getElementById("flight-progress-track");
  const progressFill = document.getElementById("flight-progress-fill");

  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const frames = new Array(TOTAL_FRAMES).fill(null);
  const loadedFlags = new Array(TOTAL_FRAMES).fill(false);
  let loadedCount = 0;

  function clamp(val, min, max) {
    return Math.min(max, Math.max(min, val));
  }

  function smoothstep(edge0, edge1, x) {
    const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Pre-bake volumetric cloud textures for both Dark (midnight) and Light (daylight) themes
  function createCloudSprite(seed, width, height, palette) {
    const off = document.createElement("canvas");
    off.width = width;
    off.height = height;
    const octx = off.getContext("2d");
    const rng = mulberry32(seed);

    // Underside shadow lobes
    for (let i = 0; i < 16; i++) {
      const cx = width * (0.18 + rng() * 0.64);
      const cy = height * (0.48 + rng() * 0.24);
      const r = width * (0.14 + rng() * 0.18);
      const g = octx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
      g.addColorStop(0, palette.shadow0);
      g.addColorStop(0.55, palette.shadow1);
      g.addColorStop(1, palette.shadowOut);
      octx.fillStyle = g;
      octx.beginPath();
      octx.arc(cx, cy, r, 0, Math.PI * 2);
      octx.fill();
    }

    // Mid-body volumetric cloud puffs
    for (let i = 0; i < 20; i++) {
      const cx = width * (0.15 + rng() * 0.70);
      const cy = height * (0.34 + rng() * 0.28);
      const r = width * (0.12 + rng() * 0.16);
      const g = octx.createRadialGradient(cx, cy, r * 0.08, cx, cy, r);
      g.addColorStop(0, palette.mid0);
      g.addColorStop(0.55, palette.mid1);
      g.addColorStop(1, palette.midOut);
      octx.fillStyle = g;
      octx.beginPath();
      octx.arc(cx, cy, r, 0, Math.PI * 2);
      octx.fill();
    }

    // Upper lit rim highlights
    for (let i = 0; i < 14; i++) {
      const cx = width * (0.20 + rng() * 0.60);
      const cy = height * (0.24 + rng() * 0.22);
      const r = width * (0.09 + rng() * 0.13);
      const g = octx.createRadialGradient(cx, cy, r * 0.05, cx, cy, r);
      g.addColorStop(0, palette.rim0);
      g.addColorStop(0.5, palette.rim1);
      g.addColorStop(1, palette.rimOut);
      octx.fillStyle = g;
      octx.beginPath();
      octx.arc(cx, cy, r, 0, Math.PI * 2);
      octx.fill();
    }

    return off;
  }

  const darkCloudPalette = {
    shadow0: "rgba(10, 20, 48, 0.58)",
    shadow1: "rgba(18, 34, 72, 0.28)",
    shadowOut: "rgba(10, 20, 48, 0)",
    mid0: "rgba(74, 110, 168, 0.42)",
    mid1: "rgba(44, 72, 124, 0.20)",
    midOut: "rgba(44, 72, 124, 0)",
    rim0: "rgba(195, 222, 255, 0.26)",
    rim1: "rgba(118, 168, 228, 0.12)",
    rimOut: "rgba(118, 168, 228, 0)"
  };

  const lightCloudPalette = {
    shadow0: "rgba(148, 179, 214, 0.42)",
    shadow1: "rgba(186, 212, 240, 0.22)",
    shadowOut: "rgba(186, 212, 240, 0)",
    mid0: "rgba(241, 247, 255, 0.72)",
    mid1: "rgba(226, 239, 253, 0.42)",
    midOut: "rgba(226, 239, 253, 0)",
    rim0: "rgba(255, 255, 255, 0.88)",
    rim1: "rgba(240, 249, 255, 0.45)",
    rimOut: "rgba(240, 249, 255, 0)"
  };

  let darkCloudSprites = null;
  let lightCloudSprites = null;
  let framesPreloaded = false;

  function ensureCloudSprites() {
    if (darkCloudSprites && lightCloudSprites) return;
    darkCloudSprites = [
      createCloudSprite(104729, 560, 340, darkCloudPalette),
      createCloudSprite(224737, 640, 380, darkCloudPalette),
      createCloudSprite(350377, 500, 300, darkCloudPalette)
    ];
    lightCloudSprites = [
      createCloudSprite(104729, 560, 340, lightCloudPalette),
      createCloudSprite(224737, 640, 380, lightCloudPalette),
      createCloudSprite(350377, 500, 300, lightCloudPalette)
    ];
  }

  // Offscreen feather buffer for clean zoomed-out aircraft integration
  const aircraftBuffer = document.createElement("canvas");
  const actx = aircraftBuffer.getContext("2d");

  // Deterministic starfield & 3D floating atmospheric particles
  const starRng = mulberry32(7372026);
  const stars = Array.from({ length: 55 }, () => ({
    x: starRng(),
    y: starRng() * 0.72,
    r: 0.6 + starRng() * 1.4,
    alpha: 0.2 + starRng() * 0.55
  }));

  const partRng = mulberry32(900142);
  const particles = Array.from({ length: 85 }, () => ({
    nx: (partRng() - 0.5) * 2.1,
    ny: (partRng() - 0.5) * 1.7,
    z0: partRng(),
    size: 0.9 + partRng() * 2.2,
    toneType: partRng() > 0.78 ? 2 : partRng() > 0.68 ? 1 : 0
  }));

  function frameUrl(index) {
    const num = String(index + 1).padStart(3, "0");
    return `frames/ezgif-frame-${num}.jpg`;
  }

  function updatePreloadBadge() {
    if (!hudPreloadStatus) return;
    if (loadedCount >= TOTAL_FRAMES) {
      hudPreloadStatus.textContent = "118/118 SYNCED";
    } else {
      hudPreloadStatus.textContent = `${loadedCount}/${TOTAL_FRAMES} CACHED`;
    }
  }

  let currentFrameTarget = 0;

  function loadSingleFrame(index) {
    return new Promise((resolve) => {
      if (frames[index]) {
        resolve();
        return;
      }
      const img = new Image();
      img.decoding = "async";
      const finalize = () => {
        loadedFlags[index] = true;
        loadedCount++;
        updatePreloadBadge();
        if (Math.abs(index - currentFrameTarget) <= 6) {
          requestTick();
        }
        resolve();
      };
      img.onload = () => {
        if (typeof img.decode === "function") {
          img.decode().catch(() => {}).then(finalize);
        } else {
          finalize();
        }
      };
      img.onerror = () => resolve();
      img.src = frameUrl(index);
      frames[index] = img;
    });
  }

  async function preloadAllFrames() {
    await loadSingleFrame(0);
    const priorityIndices = [];
    const restIndices = [];
    for (let i = 1; i < TOTAL_FRAMES; i++) {
      if (i % 6 === 0 || i === TOTAL_FRAMES - 1) {
        priorityIndices.push(i);
      } else {
        restIndices.push(i);
      }
    }
    const ordered = priorityIndices.concat(restIndices);
    const BATCH_SIZE = 8;
    for (let i = 0; i < ordered.length; i += BATCH_SIZE) {
      const batch = ordered.slice(i, i + BATCH_SIZE).map((idx) => loadSingleFrame(idx));
      await Promise.all(batch);
    }
  }

  let viewportWidth = 0;
  let viewportHeight = 0;

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    viewportWidth = Math.max(1, Math.round(rect.width));
    viewportHeight = Math.max(1, Math.round(rect.height));
    const backingW = Math.round(viewportWidth * dpr);
    const backingH = Math.round(viewportHeight * dpr);

    // Only reset backing buffer when size actually changes (avoids black flash flicker)
    if (canvas.width !== backingW || canvas.height !== backingH) {
      canvas.width = backingW;
      canvas.height = backingH;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (aircraftBuffer.width !== backingW || aircraftBuffer.height !== backingH) {
      aircraftBuffer.width = backingW;
      aircraftBuffer.height = backingH;
    }
    actx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function findNearestLoaded(targetIndex) {
    if (loadedFlags[targetIndex]) return targetIndex;
    for (let offset = 1; offset < TOTAL_FRAMES; offset++) {
      if (targetIndex - offset >= 0 && loadedFlags[targetIndex - offset]) return targetIndex - offset;
      if (targetIndex + offset < TOTAL_FRAMES && loadedFlags[targetIndex + offset]) return targetIndex + offset;
    }
    return -1;
  }

  function isDarkMode() {
    return document.documentElement.classList.contains("dark");
  }

  function drawSkyBackground(p, isDark) {
    const bgGrad = ctx.createLinearGradient(0, 0, 0, viewportHeight);
    if (isDark) {
      bgGrad.addColorStop(0, "#02050d");
      bgGrad.addColorStop(0.45, "#07122b");
      bgGrad.addColorStop(0.78, "#0c1c42");
      bgGrad.addColorStop(1, "#040814");
    } else {
      bgGrad.addColorStop(0, "#93c5fd");
      bgGrad.addColorStop(0.42, "#dbeafe");
      bgGrad.addColorStop(0.78, "#eff6ff");
      bgGrad.addColorStop(1, "#f8fafc");
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, viewportWidth, viewportHeight);

    // Horizon atmospheric bloom
    const horizonAlpha = (isDark ? 0.24 : 0.32) + smoothstep(0.05, 0.55, p) * 0.22;
    const horizonGrad = ctx.createRadialGradient(
      viewportWidth * 0.5,
      viewportHeight * 0.52,
      viewportWidth * 0.04,
      viewportWidth * 0.5,
      viewportHeight * 0.52,
      Math.max(viewportWidth, viewportHeight) * 0.65
    );
    if (isDark) {
      horizonGrad.addColorStop(0, `rgba(56, 130, 246, ${horizonAlpha})`);
      horizonGrad.addColorStop(0.45, `rgba(6, 182, 212, ${horizonAlpha * 0.45})`);
      horizonGrad.addColorStop(1, "rgba(4, 8, 20, 0)");
    } else {
      horizonGrad.addColorStop(0, `rgba(255, 255, 255, ${horizonAlpha * 1.4})`);
      horizonGrad.addColorStop(0.45, `rgba(125, 211, 252, ${horizonAlpha * 0.65})`);
      horizonGrad.addColorStop(1, "rgba(239, 246, 255, 0)");
    }
    ctx.fillStyle = horizonGrad;
    ctx.fillRect(0, 0, viewportWidth, viewportHeight);

    // Subtle high-altitude stars in Dark mode; crisp high-altitude light mist rays in Light mode
    if (isDark) {
      const starVisibility = 1 - smoothstep(0.08, 0.45, p);
      if (starVisibility > 0.01) {
        for (let i = 0; i < stars.length; i++) {
          const s = stars[i];
          ctx.fillStyle = `rgba(219, 234, 254, ${(s.alpha * starVisibility).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(s.x * viewportWidth, s.y * viewportHeight, s.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  function drawEmergingAircraft(p, frameIdx, isDark) {
    // Keep the AEROLINK aircraft clearly visible from frame 0 behind the centered hero so scroll continues directly from it
    const emerge = 1;

    const idx = findNearestLoaded(frameIdx);
    if (idx < 0) return;
    const img = frames[idx];
    if (!img || !img.naturalWidth || !img.naturalHeight) return;

    const sx = 0;
    const sy = LETTERBOX_CROP_Y;
    const sw = img.naturalWidth;
    const sh = img.naturalHeight - LETTERBOX_CROP_Y * 2;

    const flightT = clamp(p, 0, 1);
    const aspect = viewportWidth / viewportHeight;

    // Framing keeps the entire AEROLINK jet cleanly visible above/behind the centered title
    const zoomStart = aspect >= 1.25 ? 0.86 : 0.94;
    const zoomEnd = aspect >= 1.25 ? 0.98 : 1.06;
    const cameraZoom = zoomStart + smoothstep(0, 1, flightT) * (zoomEnd - zoomStart);

    const cameraPanX = Math.sin(flightT * Math.PI) * (-viewportWidth * 0.016);
    const cameraPanY = (0.5 - flightT) * (viewportHeight * 0.02);
    const cameraRoll = Math.sin(flightT * Math.PI * 1.15) * 0.012;

    const containScale = Math.min(viewportWidth / sw, viewportHeight / sh);
    const dw = sw * containScale * cameraZoom;
    const dh = sh * containScale * cameraZoom;
    const cx = viewportWidth * 0.5 + cameraPanX;
    const cy = viewportHeight * 0.42 + cameraPanY;

    // Render and softly feather all 4 edges inside offscreen buffer
    actx.clearRect(0, 0, viewportWidth, viewportHeight);
    actx.save();
    actx.translate(cx, cy);
    actx.rotate(cameraRoll);
    actx.drawImage(img, sx, sy, sw, sh, -dw * 0.5, -dh * 0.5, dw, dh);

    // Minimal theme tint so the AEROLINK jet livery stays razor sharp from frame 001
    actx.globalCompositeOperation = "source-atop";
    if (isDark) {
      const darkWash = 0.14 - smoothstep(0.15, 0.85, p) * 0.08;
      actx.fillStyle = `rgba(6, 15, 38, ${darkWash.toFixed(3)})`;
      actx.fillRect(-dw * 0.5, -dh * 0.5, dw, dh);
    }

    // Smooth 4-edge gradient fade so frame edges melt seamlessly into sky
    actx.globalCompositeOperation = "destination-in";
    const hMask = actx.createLinearGradient(-dw * 0.5, 0, dw * 0.5, 0);
    hMask.addColorStop(0.0, "rgba(0,0,0,0)");
    hMask.addColorStop(0.18, "rgba(0,0,0,1)");
    hMask.addColorStop(0.82, "rgba(0,0,0,1)");
    hMask.addColorStop(1.0, "rgba(0,0,0,0)");
    actx.fillStyle = hMask;
    actx.fillRect(-dw * 0.5, -dh * 0.5, dw, dh);

    const vMask = actx.createLinearGradient(0, -dh * 0.5, 0, dh * 0.5);
    vMask.addColorStop(0.0, "rgba(0,0,0,0)");
    vMask.addColorStop(0.18, "rgba(0,0,0,1)");
    vMask.addColorStop(0.82, "rgba(0,0,0,1)");
    vMask.addColorStop(1.0, "rgba(0,0,0,0)");
    actx.fillStyle = vMask;
    actx.fillRect(-dw * 0.5, -dh * 0.5, dw, dh);
    actx.restore();

    // Composite feathered aircraft onto main canvas
    ctx.save();
    ctx.globalAlpha = emerge;
    ctx.drawImage(aircraftBuffer, 0, 0, viewportWidth, viewportHeight);
    ctx.restore();

    // Soft cast depth shadow underneath aircraft corridor
    const shadowGrad = ctx.createRadialGradient(
      cx,
      cy + dh * 0.28,
      dw * 0.05,
      cx,
      cy + dh * 0.28,
      dw * 0.55
    );
    if (isDark) {
      shadowGrad.addColorStop(0, `rgba(2, 5, 14, ${(0.34 * emerge).toFixed(3)})`);
      shadowGrad.addColorStop(1, "rgba(2, 5, 14, 0)");
    } else {
      shadowGrad.addColorStop(0, `rgba(100, 130, 175, ${(0.18 * emerge).toFixed(3)})`);
      shadowGrad.addColorStop(1, "rgba(100, 130, 175, 0)");
    }
    ctx.fillStyle = shadowGrad;
    ctx.fillRect(0, 0, viewportWidth, viewportHeight);

    // Realistic volumetric rim lighting & atmospheric bloom
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    const lightX = viewportWidth * (0.28 + flightT * 0.44);
    const lightY = viewportHeight * (0.30 + Math.sin(flightT * Math.PI) * 0.08);
    const lightGrad = ctx.createRadialGradient(lightX, lightY, 10, lightX, lightY, Math.max(viewportWidth, viewportHeight) * 0.45);
    if (isDark) {
      lightGrad.addColorStop(0, `rgba(251, 191, 36, ${(0.08 * emerge).toFixed(3)})`);
      lightGrad.addColorStop(0.35, `rgba(56, 189, 248, ${(0.09 * emerge).toFixed(3)})`);
      lightGrad.addColorStop(1, "rgba(5, 8, 17, 0)");
    } else {
      lightGrad.addColorStop(0, `rgba(255, 247, 224, ${(0.10 * emerge).toFixed(3)})`);
      lightGrad.addColorStop(0.40, `rgba(186, 230, 253, ${(0.06 * emerge).toFixed(3)})`);
      lightGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
    }
    ctx.fillStyle = lightGrad;
    ctx.fillRect(0, 0, viewportWidth, viewportHeight);
    ctx.restore();
  }

  function drawCloudLayer(sprite, cx, cy, w, h, rotation, alpha) {
    if (alpha <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cx, cy);
    ctx.rotate(rotation);
    ctx.drawImage(sprite, -w * 0.5, -h * 0.5, w, h);
    ctx.restore();
  }

  function drawSwirlingClouds(p, isDark) {
    ensureCloudSprites();
    const sprites = isDark ? darkCloudSprites : lightCloudSprites;
    const partT = smoothstep(0.0, 0.68, p);
    const cloudW = Math.max(viewportWidth * 0.56, 440);
    const cloudH = cloudW * 0.58;
    const edgeFade = 1 - smoothstep(0.55, 0.96, p) * 0.52;

    // Frame left/right sky edges behind the AEROLINK plane without obscuring the fuselage
    drawCloudLayer(
      sprites[0],
      viewportWidth * (0.06 - partT * 0.42),
      viewportHeight * (0.56 - partT * 0.06),
      cloudW,
      cloudH,
      -0.08 - p * 0.28,
      0.55 * edgeFade
    );
    drawCloudLayer(
      sprites[1],
      viewportWidth * (0.94 + partT * 0.42),
      viewportHeight * (0.54 + partT * 0.06),
      cloudW,
      cloudH,
      0.09 + p * 0.28,
      0.55 * edgeFade
    );

    // Gentle foreground side wisps on scroll
    const fgT = smoothstep(0.18, 1.0, p);
    if (fgT > 0.01) {
      const fgAlpha = Math.sin(fgT * Math.PI) * 0.34;
      drawCloudLayer(
        sprites[0],
        viewportWidth * (0.04 - fgT * 0.42),
        viewportHeight * 0.78,
        cloudW * 0.85,
        cloudH * 0.85,
        -0.15 - fgT * 0.32,
        fgAlpha
      );
      drawCloudLayer(
        sprites[2],
        viewportWidth * (0.96 + fgT * 0.42),
        viewportHeight * 0.76,
        cloudW * 0.85,
        cloudH * 0.85,
        0.15 + fgT * 0.32,
        fgAlpha
      );
    }
  }

  function drawAtmosphericParticles(p, isDark) {
    const originX = viewportWidth * 0.5;
    const originY = viewportHeight * 0.50;
    const spreadX = viewportWidth * 0.58;
    const spreadY = viewportHeight * 0.56;

    for (let i = 0; i < particles.length; i++) {
      const pt = particles[i];
      const rawZ = (pt.z0 - p * 2.15) % 1;
      const z = rawZ < 0 ? rawZ + 1 : rawZ;
      const invZ = 1 / (0.18 + z * 1.45);
      const px = originX + pt.nx * spreadX * invZ * 0.55;
      const py = originY + pt.ny * spreadY * invZ * 0.55;

      if (px < -20 || px > viewportWidth + 20 || py < -20 || py > viewportHeight + 20) continue;

      const depthFade = Math.sin(z * Math.PI);
      const radius = pt.size * (0.45 + (1 - z) * 1.25);
      const alpha = clamp(depthFade * (isDark ? 0.55 : 0.48), 0, 0.58);

      let rgb;
      if (isDark) {
        rgb = pt.toneType === 2 ? "76, 215, 246" : pt.toneType === 1 ? "251, 191, 36" : "226, 238, 255";
      } else {
        rgb = pt.toneType === 2 ? "2, 132, 199" : pt.toneType === 1 ? "217, 119, 6" : "255, 255, 255";
      }

      ctx.fillStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(px, py, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawScene(p, frameIdx) {
    if (!viewportWidth || !viewportHeight) return;
    const dark = isDarkMode();
    drawSkyBackground(p, dark);
    drawSwirlingClouds(p, dark);
    drawEmergingAircraft(p, frameIdx, dark);
    drawAtmosphericParticles(p, dark);

    // Smooth edge transition vignette near 100% scroll completion
    const endFade = smoothstep(0.86, 1.0, p);
    if (endFade > 0.01) {
      ctx.fillStyle = dark
        ? `rgba(5, 8, 17, ${(endFade * 0.55).toFixed(3)})`
        : `rgba(248, 250, 252, ${(endFade * 0.60).toFixed(3)})`;
      ctx.fillRect(0, 0, viewportWidth, viewportHeight);
    }
  }

  function getScrollProgress() {
    const rect = section.getBoundingClientRect();
    const scrollable = section.offsetHeight - window.innerHeight;
    if (scrollable <= 0) return 0;
    return clamp(-rect.top / scrollable, 0, 1);
  }

  function updateOverlays(p, rawTarget, frameIdx) {
    // Heading & subheading fade smoothly with upward movement and disappear completely by 30%
    if (heroIntro) {
      const textProgress = rawTarget >= 0.30 ? Math.max(p, rawTarget) : p;
      const fadeT = smoothstep(0.0, 0.30, textProgress);
      const isHidden = textProgress >= 0.30 || fadeT >= 0.999;
      heroIntro.style.opacity = isHidden ? "0" : String(1 - fadeT);
      heroIntro.style.transform = `translate3d(0, ${(-fadeT * 44).toFixed(2)}px, 0)`;
      heroIntro.style.visibility = isHidden ? "hidden" : "visible";
    }

    if (scrollCue) {
      const cueFade = smoothstep(0.0, 0.08, p);
      scrollCue.style.opacity = String(1 - cueFade);
      scrollCue.style.visibility = cueFade >= 0.99 ? "hidden" : "visible";
    }

    const displayFrame = frameIdx + 1;
    if (hudFrameCounter) hudFrameCounter.textContent = `${String(displayFrame).padStart(3, "0")} / ${TOTAL_FRAMES}`;
    if (progressFill) progressFill.style.width = `${(p * 100).toFixed(2)}%`;
    if (progressTrack) progressTrack.setAttribute("aria-valuenow", String(displayFrame));

    const altitude = Math.round(38000 - p * 25600);
    if (hudAltitude) hudAltitude.textContent = `${altitude.toLocaleString("en-US")} FT`;

    const mach = (0.85 - p * 0.07).toFixed(2);
    if (hudMach) hudMach.textContent = `MACH ${mach}`;

    if (hudStatus) {
      if (p < 0.18) hudStatus.textContent = "AL-737 · CLOUD APPROACH";
      else if (p < 0.55) hudStatus.textContent = "AL-737 · EMERGING VECTOR";
      else hudStatus.textContent = "AL-737 · FORWARD CRUISE";
    }
  }

  let targetProgress = 0;
  let smoothProgress = 0;
  let rafId = null;

  function renderLoop() {
    targetProgress = getScrollProgress();
    if (prefersReducedMotion) {
      smoothProgress = targetProgress;
    } else {
      const delta = targetProgress - smoothProgress;
      smoothProgress += Math.abs(delta) < 0.0003 ? delta : delta * 0.22;
    }

    const flightT = clamp(smoothProgress, 0, 1);
    const frameIdx = clamp(Math.round(flightT * (TOTAL_FRAMES - 1)), 0, TOTAL_FRAMES - 1);
    currentFrameTarget = frameIdx;

    drawScene(smoothProgress, frameIdx);
    updateOverlays(smoothProgress, targetProgress, frameIdx);

    if (Math.abs(targetProgress - smoothProgress) > 0.0003) {
      rafId = requestAnimationFrame(renderLoop);
    } else {
      rafId = null;
    }
  }

  function requestTick() {
    if (!rafId) {
      rafId = requestAnimationFrame(renderLoop);
    }
  }

  if (progressTrack) {
    let isDragging = false;
    function scrubToPointer(clientX) {
      const rect = progressTrack.getBoundingClientRect();
      const ratio = clamp((clientX - rect.left) / rect.width, 0, 1);
      const sectionTop = window.scrollY + section.getBoundingClientRect().top;
      const scrollable = section.offsetHeight - window.innerHeight;
      window.scrollTo({ top: sectionTop + ratio * scrollable, behavior: "auto" });
    }
    progressTrack.addEventListener("pointerdown", (e) => {
      isDragging = true;
      progressTrack.setPointerCapture(e.pointerId);
      scrubToPointer(e.clientX);
    });
    progressTrack.addEventListener("pointermove", (e) => {
      if (isDragging) scrubToPointer(e.clientX);
    });
    progressTrack.addEventListener("pointerup", () => { isDragging = false; });
    progressTrack.addEventListener("pointercancel", () => { isDragging = false; });
  }

  window.addEventListener("scroll", requestTick, { passive: true });
  window.addEventListener("resize", () => {
    resizeCanvas();
    requestTick();
  });
  window.addEventListener("aerolink-theme-change", () => {
    drawScene(smoothProgress, currentFrameTarget);
    requestTick();
  });

  window.__aerolinkRefreshCanvas = () => {
    ensureCloudSprites();
    if (!framesPreloaded) {
      framesPreloaded = true;
      preloadAllFrames();
    }
    resizeCanvas();
    targetProgress = getScrollProgress();
    smoothProgress = targetProgress;
    const flightT = clamp(smoothProgress, 0, 1);
    const frameIdx = clamp(Math.round(flightT * (TOTAL_FRAMES - 1)), 0, TOTAL_FRAMES - 1);
    currentFrameTarget = frameIdx;
    drawScene(smoothProgress, frameIdx);
    updateOverlays(smoothProgress, targetProgress, frameIdx);
    requestTick();
  };

  // Pre-warm frame 001 silently during idle time so Flight 3D opens with zero blank frame
  const warmFirstFrame = () => {
    loadSingleFrame(0);
  };
  if (typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(warmFirstFrame, { timeout: 1800 });
  } else {
    setTimeout(warmFirstFrame, 1300);
  }

  // Defer heavy 118-frame & cloud baking until Flight 3D view is actually opened so login is instant!
  const expViewEl = document.getElementById("view-experience");
  if (expViewEl && !expViewEl.classList.contains("hidden")) {
    window.__aerolinkRefreshCanvas();
  }
})();

// 4. SMOOTH ANCHOR SCROLLING & ACTIVE NAV HIGHLIGHT
(function initNavigation() {
  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.addEventListener("click", (e) => {
    const anchor = e.target.closest('a[href^="#"]');
    if (!anchor) return;
    const id = anchor.getAttribute("href").slice(1);
    if (!id) return;
    const target = document.getElementById(id);
    if (!target) return;
    e.preventDefault();
    target.scrollIntoView({ behavior: prefersReducedMotion ? "auto" : "smooth", block: "start" });
  });

  const activeClasses = ["bg-primary-container", "text-on-primary-container", "font-medium", "shadow-[0_0_20px_rgba(36,107,253,0.4)]"];
  const inactiveClasses = ["text-text-secondary", "hover:text-text-primary", "hover:bg-surface-variant/40", "font-body-sm"];
  let sectionObserver = null;

  function bindNavObserver() {
    if (sectionObserver) {
      sectionObserver.disconnect();
      sectionObserver = null;
    }

    const navPills = Array.from(document.querySelectorAll(".nav-pill"));
    const sections = navPills
      .map((pill) => document.getElementById(pill.dataset.section))
      .filter((sec) => sec && !sec.classList.contains("hidden"));

    function setActivePill(sectionId) {
      navPills.forEach((pill) => {
        const isMatch = pill.dataset.section === sectionId;
        if (isMatch) {
          pill.classList.remove(...inactiveClasses);
          pill.classList.add(...activeClasses);
          pill.setAttribute("aria-current", "page");
        } else {
          pill.classList.remove(...activeClasses);
          pill.classList.add(...inactiveClasses);
          pill.removeAttribute("aria-current");
        }
      });
    }

    if (!sections.length) return;

    sectionObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setActivePill(entry.target.id);
          }
        });
      },
      { rootMargin: "-35% 0px -55% 0px", threshold: 0 }
    );

    sections.forEach((sec) => sectionObserver.observe(sec));
  }

  window.__aerolinkRefreshNav = bindNavObserver;
  bindNavObserver();
})();

// 5. SCROLL-TRIGGERED SECTION REVEALS & THROUGHPUT CHART BAR ANIMATION
(function initScrollAnimations() {
  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let scrollObserver = null;
  let barObserver = null;

  function bindScrollAnimations() {
    if (scrollObserver) scrollObserver.disconnect();
    if (barObserver) barObserver.disconnect();

    if (prefersReducedMotion) {
      document.querySelectorAll(".reveal-on-scroll").forEach((el) => el.classList.add("is-revealed"));
      document.querySelectorAll(".throughput-bar").forEach((bar) => bar.classList.add("animate-bar-grow"));
      return;
    }

    scrollObserver = new IntersectionObserver(
      (entries, observer) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-revealed");
            observer.unobserve(entry.target);
          }
        });
      },
      { root: null, rootMargin: "0px 0px -40px 0px", threshold: 0.04 }
    );

    document.querySelectorAll(".reveal-on-scroll").forEach((el) => {
      if (!el.classList.contains("is-revealed")) {
        scrollObserver.observe(el);
      }
    });

    const targetToObserve = document.querySelector(".throughput-card") || document.getElementById("operations");
    if (targetToObserve) {
      barObserver = new IntersectionObserver(
        (entries, observer) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              document.querySelectorAll(".throughput-bar").forEach((bar) => bar.classList.add("animate-bar-grow"));
              observer.unobserve(entry.target);
            }
          });
        },
        { root: null, rootMargin: "0px 0px -40px 0px", threshold: 0.15 }
      );
      barObserver.observe(targetToObserve);
    }
  }

  window.__aerolinkRefreshReveals = bindScrollAnimations;
  bindScrollAnimations();
})();

window.aerolinkRefreshViewport = function aerolinkRefreshViewport() {
  if (typeof window.__aerolinkRefreshCanvas === "function") window.__aerolinkRefreshCanvas();
  if (typeof window.__aerolinkRefreshNav === "function") window.__aerolinkRefreshNav();
  if (typeof window.__aerolinkRefreshReveals === "function") window.__aerolinkRefreshReveals();
};
