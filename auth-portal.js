/**
 * AEROLINK Authentication, Role-Based Routing & Operations Portal Engine
 * Supports unified login via Email, Username, or Operator ID + Password,
 * Face ID / Social quick sign-in, self-registration with live password meter,
 * multi-view switching across Trips / Book / Track / Bags / Airport / Pass / Me / 3D Flight,
 * and Admin / Security consoles.
 */
(function initAerolinkPortal() {
  "use strict";

  const STORAGE_KEYS = {
    ACCOUNTS: "aerolink_accounts_v2",
    SESSION: "aerolink_session_v2",
    ADMIN_SESSION: "aerolink_admin_session_v2",
    SECURITY_SESSION: "aerolink_security_session_v2",
    BAGS: "aerolink_bags_v2",
    INCIDENTS: "aerolink_incidents_v2",
    AUDIT: "aerolink_audit_v2",
    AIRLINES: "aerolink_airlines_v1"
  };

  const PATH_NORM = (window.location.pathname || "").replace(/\/+$/, "").toLowerCase();
  const IS_ADMIN_PAGE =
    document.body?.dataset?.portalMode === "admin" ||
    PATH_NORM === "/admin" ||
    PATH_NORM.endsWith("/admin") ||
    PATH_NORM.endsWith("/admin.html");
  const IS_SECURITY_PAGE =
    document.body?.dataset?.portalMode === "security" ||
    PATH_NORM === "/security" ||
    PATH_NORM.endsWith("/security") ||
    PATH_NORM.endsWith("/security.html");
  const ACTIVE_SESSION_KEY = IS_ADMIN_PAGE
    ? STORAGE_KEYS.ADMIN_SESSION
    : IS_SECURITY_PAGE
    ? STORAGE_KEYS.SECURITY_SESSION
    : STORAGE_KEYS.SESSION;

  // Pure-JS SHA-256 so password hashing works identically across HTTPS, HTTP localhost, and file://
  function sha256(ascii) {
    function rightRotate(value, amount) {
      return (value >>> amount) | (value << (32 - amount));
    }
    const mathPow = Math.pow;
    const maxWord = mathPow(2, 32);
    const lengthProperty = "length";
    let i, j;
    let result = "";
    const words = [];
    const asciiBitLength = ascii[lengthProperty] * 8;
    let hash = (sha256.h = sha256.h || []);
    const k = (sha256.k = sha256.k || []);
    let primeCounter = k[lengthProperty];

    const isComposite = {};
    for (let candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (i = 0; i < 313; i += candidate) {
          isComposite[i] = candidate;
        }
        hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
        k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
      }
    }

    ascii += "\x80";
    while ((ascii[lengthProperty] % 64) - 56) ascii += "\x00";
    for (i = 0; i < ascii[lengthProperty]; i++) {
      j = ascii.charCodeAt(i);
      if (j >> 8) return "";
      words[i >> 2] |= j << (((3 - i) % 4) * 8);
    }
    words[words[lengthProperty]] = (asciiBitLength / maxWord) | 0;
    words[words[lengthProperty]] = asciiBitLength;

    for (j = 0; j < words[lengthProperty]; ) {
      const w = words.slice(j, (j += 16));
      const oldHash = hash;
      hash = hash.slice(0, 8);

      for (i = 0; i < 64; i++) {
        const w15 = w[i - 15], w2 = w[i - 2];
        const a = hash[0], e = hash[4];
        const temp1 =
          hash[7] +
          (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
          ((e & hash[5]) ^ (~e & hash[6])) +
          k[i] +
          (w[i] =
            i < 16
              ? w[i]
              : (w[i - 16] +
                  (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                  w[i - 7] +
                  (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
                0);
        const temp2 =
          (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
          ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));

        hash = [(temp1 + temp2) | 0].concat(hash);
        hash[4] = (hash[4] + temp1) | 0;
      }

      for (i = 0; i < 8; i++) {
        hash[i] = (hash[i] + oldHash[i]) | 0;
      }
    }

    for (i = 0; i < 8; i++) {
      for (j = 3; j + 1; j--) {
        const b = (hash[i] >> (j * 8)) & 255;
        result += (b < 16 ? 0 : "") + b.toString(16);
      }
    }
    return result;
  }

  function hashPassword(id, rawPassword) {
    const utf8 = unescape(encodeURIComponent(`AEROLINK_OBSIDIAN_2026:${String(id).toUpperCase()}:${rawPassword}`));
    return sha256(utf8);
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function getInitials(name) {
    const parts = String(name || "AL").trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function formatTimestamp(isoString) {
    if (!isoString) return "NEVER";
    try {
      const date = new Date(isoString);
      return date.toLocaleString("en-GB", {
        month: "short",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false
      });
    } catch (_) {
      return isoString;
    }
  }

  function createSeedAccounts() {
    return [
      {
        id: "AX-4471",
        username: "sophia.w",
        email: "sophia.w@mail.com",
        passwordHash: hashPassword("AX-4471", "Aero@2026"),
        fullName: "Sophia Williams",
        role: "user",
        tier: "GOLD",
        points: 42180,
        memberNo: "AX 4471 8820",
        memberSince: "2019",
        status: "ACTIVE",
        assignedFlight: "AX 412 · AMS ➔ LIS",
        assignedBag: "0412 2481",
        gate: "D14",
        seat: "12A",
        createdAt: "2019-04-12T08:00:00.000Z",
        lastLogin: null
      },
      {
        id: "ADM-001",
        username: "admin",
        email: "admin@aerolink.aero",
        passwordHash: hashPassword("ADM-001", "Admin@737"),
        fullName: "Arham Ali",
        role: "admin",
        tier: "COMMAND",
        points: 98400,
        memberNo: "ADM-001",
        memberSince: "2020",
        status: "ACTIVE",
        assignedFlight: "ALL NETWORK",
        assignedBag: "EK 784502",
        gate: "COMMAND DECK",
        seat: "UNRESTRICTED",
        createdAt: "2026-12-01T08:00:00.000Z",
        lastLogin: null
      },
      {
        id: "SEC-104",
        username: "security",
        email: "security@aerolink.aero",
        passwordHash: hashPassword("SEC-104", "Security@737"),
        fullName: "Tariq Vance",
        role: "security",
        tier: "OPS",
        points: 18500,
        memberNo: "SEC-104",
        memberSince: "2022",
        status: "ACTIVE",
        assignedFlight: "T3 SCREENING",
        assignedBag: "EK 784502",
        gate: "CHECKPOINT D14",
        seat: "SCANNER 09",
        createdAt: "2026-12-01T08:15:00.000Z",
        lastLogin: null
      },
      {
        id: "USR-204",
        username: "user",
        email: "sara.khan@mail.com",
        passwordHash: hashPassword("USR-204", "User@737"),
        fullName: "Sara Khan",
        role: "user",
        tier: "GOLD",
        points: 29450,
        memberNo: "AX 2049 1102",
        memberSince: "2023",
        status: "ACTIVE",
        assignedFlight: "EK 001 · DXB ➔ LHR",
        assignedBag: "EK 784502",
        gate: "A12",
        seat: "04A",
        createdAt: "2026-12-03T06:00:00.000Z",
        lastLogin: null
      }
    ];
  }

  function createSeedBags() {
    return [
      {
        bagId: "0412 2481",
        ownerId: "AX-4471",
        ownerName: "Sophia Williams",
        flight: "AX 412",
        route: "AMS ➔ LIS",
        checkpoint: "AMS Departures 3 · Desk 8",
        hold: "Hold 2 · Pallet #09",
        belt: "Belt 4 · LIS Arrivals",
        weightKg: 18.4,
        status: "ON BOARD",
        securityState: "CLEARED",
        updatedBy: "SEC-104",
        updatedAt: "2026-12-19T13:51:00.000Z",
        note: "Loaded on AX 412 · On your aircraft"
      },
      {
        bagId: "EK 784502",
        ownerId: "USR-204",
        ownerName: "Sara Khan",
        flight: "EK 001",
        route: "DXB ➔ LHR",
        checkpoint: "X-Ray Scanner 09",
        hold: "Hold 2A · Pallet #14",
        belt: "Belt 08 · LHR T3",
        weightKg: 24.5,
        status: "LOADED",
        securityState: "CLEARED",
        updatedBy: "SEC-104",
        updatedAt: "2026-12-19T06:28:00.000Z",
        note: "Loaded on board · RFID beacon active"
      },
      {
        bagId: "EK 912440",
        ownerId: "USR-209",
        ownerName: "Zain Raza",
        flight: "EK 201",
        route: "DXB ➔ JFK",
        checkpoint: "Zone C · Scanner 04",
        hold: "Hold 1B · Pallet #06",
        belt: "Belt 03 · JFK T4",
        weightKg: 19.2,
        status: "SCREENING",
        securityState: "PENDING",
        updatedBy: "SYSTEM",
        updatedAt: "2026-12-19T06:40:00.000Z",
        note: "In queue for automated X-ray verification"
      },
      {
        bagId: "EK 440118",
        ownerId: "USR-312",
        ownerName: "Elena Rostova",
        flight: "EK 019",
        route: "DXB ➔ MAN",
        checkpoint: "Terminal 3 · Bay 02",
        hold: "Hold Area · Inspection",
        belt: "Hold Bay",
        weightKg: 28.0,
        status: "HOLD",
        securityState: "FLAGGED",
        updatedBy: "SEC-104",
        updatedAt: "2026-12-19T06:50:00.000Z",
        note: "High-density power bank detected — manual inspect required"
      }
    ];
  }

  function createSeedIncidents() {
    return [
      {
        id: "INC-901",
        checkpoint: "AMS Pier D · Scanner 09",
        severity: "HIGH",
        status: "OPEN",
        reportedBy: "SEC-104",
        timestamp: "2026-12-19T06:51:00.000Z",
        summary: "Bag EK 440118 flagged for unshielded lithium cell pack during dual-energy scan."
      },
      {
        id: "INC-898",
        checkpoint: "Gate D14 Biometric Lane",
        severity: "MEDIUM",
        status: "INVESTIGATING",
        reportedBy: "SEC-104",
        timestamp: "2026-12-19T06:34:00.000Z",
        summary: "Boarding scanner #2 latency spike (420ms); fallback QR verification active."
      }
    ];
  }

  function createSeedAudit() {
    return [
      {
        id: "AUD-1001",
        timestamp: "2026-12-19T13:51:00.000Z",
        actorId: "SEC-104",
        role: "security",
        action: "BAG_CLEARED",
        detail: "Cleared bag 0412 2481 for AX 412 (AMS -> LIS)"
      },
      {
        id: "AUD-1002",
        timestamp: "2026-12-19T06:50:00.000Z",
        actorId: "SEC-104",
        role: "security",
        action: "BAG_FLAGGED",
        detail: "Flagged bag EK 440118 for secondary inspection"
      },
      {
        id: "AUD-1003",
        timestamp: "2026-12-19T07:00:00.000Z",
        actorId: "ADM-001",
        role: "admin",
        action: "SYSTEM_SYNC",
        detail: "AEROLINK Unified Flight & Operations OS initialized"
      }
    ];
  }

  function loadJson(key, fallbackFactory) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) {
        const initial = fallbackFactory();
        localStorage.setItem(key, JSON.stringify(initial));
        return initial;
      }
      return JSON.parse(raw);
    } catch (_) {
      const initial = fallbackFactory();
      try {
        localStorage.setItem(key, JSON.stringify(initial));
      } catch (__) {}
      return initial;
    }
  }

  function saveJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (_) {}
  }

  function createSeedAirlines() {
    return [
      {
        id: "AIR-PK",
        code: "PK",
        badgeLabel: "PIA · PK",
        name: "Pakistan International Airlines",
        aircraft: "Boeing 777-200ER",
        detail: "AP-BMH · Long-Haul",
        flightNo: "AX 226",
        baseFare: 212,
        badgeBg: "bg-emerald-600/90",
        accentText: "text-emerald-500",
        imageSrc: "images/airlines/pia-777.jpg",
        status: "ACTIVE",
        isCore: true
      },
      {
        id: "AIR-QR",
        code: "QR",
        badgeLabel: "QATAR · QR",
        name: "Qatar Airways",
        aircraft: "Airbus A350-1000",
        detail: "A7-ALU · Doha Hub",
        flightNo: "AX 660",
        baseFare: 129,
        badgeBg: "bg-[#6d1d3a]/90",
        accentText: "text-amber-500",
        imageSrc: "images/airlines/qatar-a350.jpg",
        status: "ACTIVE",
        isCore: true
      },
      {
        id: "AIR-EK",
        code: "EK",
        badgeLabel: "EMIRATES · EK",
        name: "Emirates",
        aircraft: "Airbus A380-800",
        detail: "A6-EEX · DXB Terminal 3",
        flightNo: "AX 118",
        baseFare: 176,
        badgeBg: "bg-red-600/90",
        accentText: "text-primary",
        imageSrc: "images/airlines/emirates-a380.jpg",
        status: "ACTIVE",
        isCore: true
      },
      {
        id: "AIR-KL",
        code: "KL",
        badgeLabel: "KLM · KL",
        name: "KLM Royal Dutch Airlines",
        aircraft: "Boeing 737-800",
        detail: "Schiphol AMS Hub",
        flightNo: "AX 412",
        baseFare: 148,
        badgeBg: "bg-sky-600/90",
        accentText: "text-sky-400",
        imageSrc: "images/airlines/klm-jet.jpg",
        status: "ACTIVE",
        isCore: true
      },
      {
        id: "AIR-BA",
        code: "BA",
        badgeLabel: "BRITISH · BA",
        name: "British Airways",
        aircraft: "Boeing 747-400",
        detail: "G-CIVU · LHR Hub",
        flightNo: "AX 884",
        baseFare: 118,
        badgeBg: "bg-blue-800/90",
        accentText: "text-primary",
        imageSrc: "images/airlines/ba-747.jpg",
        status: "ACTIVE",
        isCore: true
      },
      {
        id: "AIR-LH",
        code: "LH",
        badgeLabel: "LUFTHANSA · LH",
        name: "Lufthansa",
        aircraft: "Airbus A321-200",
        detail: "D-AISR · European Network",
        flightNo: "LH 902",
        baseFare: 164,
        badgeBg: "bg-slate-800/90",
        accentText: "text-amber-400",
        imageSrc: "images/airlines/lufthansa-jet.jpg",
        status: "ACTIVE",
        isCore: true
      }
    ];
  }

  function sanitizeAirlineImage(raw) {
    const val = String(raw || "").trim();
    if (/^images\/airlines\/[a-z0-9._-]+$/i.test(val)) return val;
    if (/^https?:\/\//i.test(val)) return val;
    if (/^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(val)) return val;
    return "images/airlines/emirates-a380.jpg";
  }

  const CORE_AIRLINE_IDS = new Set(["AIR-PK", "AIR-QR", "AIR-EK", "AIR-KL", "AIR-BA", "AIR-LH"]);

  function getAirlines() {
    let list = loadJson(STORAGE_KEYS.AIRLINES, createSeedAirlines);
    if (!Array.isArray(list) || !list.length) {
      list = createSeedAirlines();
      saveJson(STORAGE_KEYS.AIRLINES, list);
    }
    return list;
  }

  function saveAirlines(list) {
    saveJson(STORAGE_KEYS.AIRLINES, list);
    window.dispatchEvent(new CustomEvent("aerolink-airlines-updated", { detail: { airlines: list } }));
  }

  const CORE_DEMO_IDS = new Set(["AX-4471", "ADM-001", "SEC-104", "USR-204"]);

  function getAccounts() {
    let list = loadJson(STORAGE_KEYS.ACCOUNTS, createSeedAccounts);
    if (!Array.isArray(list)) list = createSeedAccounts();
    const seeds = createSeedAccounts();
    let changed = false;
    for (const seed of seeds) {
      const existing = list.find((acc) => acc && acc.id === seed.id);
      if (!existing) {
        list.unshift(seed);
        changed = true;
      } else if (!existing.email || !existing.passwordHash) {
        existing.email = seed.email;
        existing.passwordHash = seed.passwordHash;
        changed = true;
      }
    }
    if (changed) saveAccounts(list);
    return list;
  }
  function saveAccounts(list) { saveJson(STORAGE_KEYS.ACCOUNTS, list); }
  function getBags() { return loadJson(STORAGE_KEYS.BAGS, createSeedBags); }
  function saveBags(list) { saveJson(STORAGE_KEYS.BAGS, list); }
  function getIncidents() { return loadJson(STORAGE_KEYS.INCIDENTS, createSeedIncidents); }
  function saveIncidents(list) { saveJson(STORAGE_KEYS.INCIDENTS, list); }
  function getAuditLogs() { return loadJson(STORAGE_KEYS.AUDIT, createSeedAudit); }

  function appendAudit(actorId, role, action, detail) {
    const logs = getAuditLogs();
    logs.unshift({
      id: "AUD-" + Math.floor(1000 + Math.random() * 9000),
      timestamp: new Date().toISOString(),
      actorId: actorId || "ANON",
      role: role || "guest",
      action,
      detail
    });
    if (logs.length > 80) logs.length = 80;
    saveJson(STORAGE_KEYS.AUDIT, logs);
  }

  function isRoleAllowedOnPage(role) {
    if (IS_ADMIN_PAGE || IS_SECURITY_PAGE) return role === "admin" || role === "security";
    return role === "user";
  }

  function getActiveRoleConfig(role) {
    if (IS_SECURITY_PAGE) return ROLE_CONFIG.security;
    return ROLE_CONFIG[role] || ROLE_CONFIG.user;
  }

  function getStoredSession() {
    try {
      const rawSession = sessionStorage.getItem(ACTIVE_SESSION_KEY) || localStorage.getItem(ACTIVE_SESSION_KEY);
      if (!rawSession) return null;
      const parsed = JSON.parse(rawSession);
      if (!parsed || !parsed.accountId) return null;
      const accounts = getAccounts();
      const acc = accounts.find((a) => a.id === parsed.accountId && a.status === "ACTIVE") || null;
      if (!acc || !isRoleAllowedOnPage(acc.role)) return null;
      return acc;
    } catch (_) {
      return null;
    }
  }

  function saveSession(account, remember) {
    const payload = JSON.stringify({
      accountId: account.id,
      role: account.role,
      loggedInAt: new Date().toISOString()
    });
    sessionStorage.setItem(ACTIVE_SESSION_KEY, payload);
    if (remember) {
      localStorage.setItem(ACTIVE_SESSION_KEY, payload);
    } else {
      localStorage.removeItem(ACTIVE_SESSION_KEY);
    }
  }

  function clearSession() {
    sessionStorage.removeItem(ACTIVE_SESSION_KEY);
    localStorage.removeItem(ACTIVE_SESSION_KEY);
  }

  // Role Navigation Profiles
  const ROLE_CONFIG = {
    user: {
      label: "GOLD · PASSENGER",
      badgeClass: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/35",
      dotClass: "bg-amber-500",
      navItems: [
        { view: "trips", label: "Trips" },
        { view: "book", label: "Book" },
        { view: "track", label: "Track" },
        { view: "bags", label: "Bags" },
        { view: "airport", label: "Airport" },
        { view: "pass", label: "Pass" },
        { view: "experience", label: "Flight 3D" },
        { view: "me", label: "Me" }
      ],
      defaultView: "trips"
    },
    security: {
      label: "SECURITY · OPS",
      badgeClass: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/40",
      dotClass: "bg-amber-500",
      navItems: [
        { view: "security", label: "Security Hub" },
        { view: "trips", label: "Trips" },
        { view: "track", label: "Track" },
        { view: "bags", label: "Bags" },
        { view: "airport", label: "Airport" },
        { view: "experience", label: "Flight 3D" }
      ],
      defaultView: "security"
    },
    admin: {
      label: "ADMIN · COMMANDER",
      badgeClass: "bg-primary/15 text-primary border-primary/40",
      dotClass: "bg-primary",
      navItems: [
        { view: "admin", label: "Admin Hub" },
        { view: "security", label: "Security" },
        { view: "trips", label: "Trips" },
        { view: "book", label: "Book" },
        { view: "track", label: "Track" },
        { view: "bags", label: "Bags" },
        { view: "experience", label: "Flight 3D" },
        { view: "me", label: "Me" }
      ],
      defaultView: "admin"
    }
  };

  const VIEW_ELEMENT_MAP = {
    trips: "view-trips",
    book: "view-book",
    pass: "view-pass",
    track: "view-track",
    bags: "view-bags",
    airport: "view-airport",
    me: "view-me",
    experience: "view-experience",
    admin: "admin-console",
    security: "security-console"
  };

  let currentAccount = null;
  let currentView = "trips";

  // DOM References
  const authGate = document.getElementById("auth-gate");
  const appShell = document.getElementById("app-shell");
  const loginPanel = document.getElementById("auth-login-panel");
  const registerPanel = document.getElementById("auth-register-panel");
  const loginForm = document.getElementById("aerolink-login-form");
  const registerForm = document.getElementById("aerolink-register-form");
  const loginIdentifierInput = document.getElementById("login-identifier");
  const loginPasswordInput = document.getElementById("login-password");
  const loginRememberInput = document.getElementById("login-remember");
  const loginErrorBox = document.getElementById("login-error-box");
  const loginErrorText = document.getElementById("login-error-text");
  const togglePwdBtn = document.getElementById("toggle-password-visibility");
  const togglePwdIcon = document.getElementById("toggle-password-icon");

  const regPasswordInput = document.getElementById("reg-password");
  const regTogglePwdBtn = document.getElementById("reg-toggle-pwd");
  const regTogglePwdIcon = document.getElementById("reg-toggle-pwd-icon");
  const registerErrorBox = document.getElementById("register-error-box");
  const registerErrorText = document.getElementById("register-error-text");

  const navRoleBadge = document.getElementById("nav-role-badge");
  const navUserInitials = document.getElementById("nav-user-initials");
  const navUserName = document.getElementById("nav-user-name");
  const navUserId = document.getElementById("nav-user-id");
  const signOutBtn = document.getElementById("logout-btn");
  const mainNav = document.getElementById("main-nav");
  const authUserCluster = document.getElementById("auth-user-cluster");
  const guestAuthPill = document.getElementById("guest-auth-pill");

  function setDisplayClass(el, visible, displayClass) {
    if (!el) return;
    if (visible) {
      el.classList.remove("hidden");
      if (displayClass) el.classList.add(displayClass);
    } else {
      if (displayClass) el.classList.remove(displayClass);
      el.classList.add("hidden");
    }
  }

  function showLoginError(message) {
    if (!loginErrorBox || !loginErrorText) return;
    loginErrorText.textContent = message;
    setDisplayClass(loginErrorBox, true, "flex");
  }

  function clearLoginError() {
    setDisplayClass(loginErrorBox, false, "flex");
  }

  function showRegisterError(message) {
    if (!registerErrorBox || !registerErrorText) return;
    registerErrorText.textContent = message;
    setDisplayClass(registerErrorBox, true, "flex");
  }

  function clearRegisterError() {
    setDisplayClass(registerErrorBox, false, "flex");
  }

  function switchAuthMode(mode) {
    clearLoginError();
    clearRegisterError();
    if (!loginPanel || !registerPanel) return;
    if (mode === "register") {
      loginPanel.classList.add("hidden");
      registerPanel.classList.remove("hidden");
      registerPanel.classList.add("view-enter");
    } else {
      registerPanel.classList.add("hidden");
      loginPanel.classList.remove("hidden");
      loginPanel.classList.add("view-enter");
    }
  }

  // Live Password Strength Meter on Create Account Screen
  function updatePasswordStrengthMeter(pwd) {
    const hasLen = pwd.length >= 8;
    const hasUpper = /[A-Z]/.test(pwd);
    const hasNum = /[0-9]/.test(pwd);
    const hasSpecial = /[^A-Za-z0-9]/.test(pwd);

    const score = [hasLen, hasUpper, hasNum, hasSpecial || pwd.length >= 12].filter(Boolean).length;

    const rules = [
      { id: "rule-len", ok: hasLen },
      { id: "rule-upper", ok: hasUpper },
      { id: "rule-num", ok: hasNum }
    ];
    rules.forEach((r) => {
      const el = document.getElementById(r.id);
      if (!el) return;
      el.classList.toggle("text-emerald-600", r.ok);
      el.classList.toggle("dark:text-emerald-400", r.ok);
      el.classList.toggle("font-semibold", r.ok);
      el.classList.toggle("text-text-secondary", !r.ok);
    });

    const bars = document.querySelectorAll("#reg-strength-bars span");
    const colorClass =
      score <= 1 ? "bg-red-500" : score === 2 ? "bg-amber-500" : score === 3 ? "bg-[#246bfd]" : "bg-emerald-500";
    bars.forEach((bar, idx) => {
      bar.className = "h-1 rounded-full transition-colors duration-300 " + (idx < score ? colorClass : "bg-border-variant");
    });
  }

  if (regPasswordInput) {
    regPasswordInput.addEventListener("input", () => updatePasswordStrengthMeter(regPasswordInput.value));
  }

  function buildNavigationForRole(role) {
    const cfg = getActiveRoleConfig(role);
    if (mainNav) {
      mainNav.innerHTML = cfg.navItems
        .map((item) => {
          return `<button type="button" class="top-nav-pill px-2.5 xl:px-3.5 py-1.5 rounded-full text-[11px] xl:text-xs font-semibold transition-all text-text-secondary hover:text-text-primary whitespace-nowrap" data-nav-view="${escapeHtml(item.view)}" data-cursor-label="${escapeHtml(item.label.toUpperCase())}">${escapeHtml(item.label)}</button>`;
        })
        .join("");
    }
  }

  function updateNavHighlights(viewKey) {
    // Desktop header pills
    document.querySelectorAll(".top-nav-pill").forEach((pill) => {
      const isMatch = pill.getAttribute("data-nav-view") === viewKey;
      if (isMatch) {
        pill.className =
          "top-nav-pill px-2.5 xl:px-3.5 py-1.5 rounded-full text-[11px] xl:text-xs font-semibold transition-all bg-[#246bfd] text-white shadow-[0_4px_14px_rgba(36,107,253,0.4)] whitespace-nowrap";
      } else {
        pill.className =
          "top-nav-pill px-2.5 xl:px-3.5 py-1.5 rounded-full text-[11px] xl:text-xs font-semibold transition-all text-text-secondary hover:text-text-primary hover:bg-surface-variant/50 whitespace-nowrap";
      }
    });

    // Mobile bottom dock tabs
    const dockMatch = viewKey === "pass" || viewKey === "airport" ? "trips" : viewKey;
    document.querySelectorAll(".dock-tab").forEach((tab) => {
      const isMatch = tab.getAttribute("data-nav-view") === dockMatch;
      tab.classList.toggle("text-primary", isMatch);
      tab.classList.toggle("font-bold", isMatch);
      tab.classList.toggle("text-text-secondary", !isMatch);
    });
  }

  function switchView(viewKey, shouldScrollTop = true) {
    if (!currentAccount) return;
    const targetId = VIEW_ELEMENT_MAP[viewKey] || VIEW_ELEMENT_MAP.trips;

    // Protect admin/security views from non-authorized roles
    if (viewKey === "admin" && currentAccount.role !== "admin") return;
    if (viewKey === "security" && currentAccount.role !== "security" && currentAccount.role !== "admin") return;

    currentView = viewKey;
    document.querySelectorAll(".app-view").forEach((el) => {
      el.classList.add("hidden");
    });

    const targetEl = document.getElementById(targetId);
    if (targetEl) {
      targetEl.classList.remove("hidden");
    }

    updateNavHighlights(viewKey);

    if (viewKey === "experience" && typeof window.aerolinkRefreshViewport === "function") {
      requestAnimationFrame(() => window.aerolinkRefreshViewport());
    }

    window.dispatchEvent(new CustomEvent("aerolink-view-change", { detail: { view: viewKey, account: currentAccount } }));

    if (shouldScrollTop) {
      window.scrollTo({ top: 0, behavior: "auto" });
    }
  }

  function renderHeaderIdentity(account) {
    if (!account) {
      if (mainNav) {
        mainNav.classList.remove("md:flex", "flex");
        mainNav.classList.add("hidden");
      }
      setDisplayClass(authUserCluster, false, "flex");
      setDisplayClass(guestAuthPill, true, "inline-flex");
      return;
    }

    const cfg = ROLE_CONFIG[account.role] || ROLE_CONFIG.user;
    if (mainNav) {
      mainNav.classList.add("md:flex");
    }
    setDisplayClass(authUserCluster, true, "flex");
    setDisplayClass(guestAuthPill, false, "inline-flex");

    if (navUserInitials) navUserInitials.textContent = getInitials(account.fullName);
    if (navUserName) navUserName.textContent = account.fullName;
    if (navUserId) navUserId.textContent = account.memberNo || account.id;
    if (navRoleBadge) {
      navRoleBadge.className = `hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border font-telemetry-mono-bold text-[10px] tracking-wider ${cfg.badgeClass}`;
      navRoleBadge.innerHTML = `<span class="w-1.5 h-1.5 rounded-full ${cfg.dotClass} animate-pulse"></span><span>${escapeHtml(cfg.label)}</span>`;
    }
  }

  // Admin Console Render
  function renderAdminDashboard() {
    if (!currentAccount || currentAccount.role !== "admin") return;

    const accounts = getAccounts();
    const bags = getBags();
    const incidents = getIncidents();
    const logs = getAuditLogs();

    const kpiAccounts = document.getElementById("admin-kpi-accounts");
    const kpiSecurity = document.getElementById("admin-kpi-security");
    const kpiFlagged = document.getElementById("admin-kpi-flagged");
    const kpiAudit = document.getElementById("admin-kpi-audit");

    if (kpiAccounts) kpiAccounts.textContent = String(accounts.length);
    if (kpiSecurity) kpiSecurity.textContent = String(incidents.filter((i) => i.status !== "RESOLVED").length);
    if (kpiFlagged) kpiFlagged.textContent = String(bags.filter((b) => b.securityState === "FLAGGED").length);
    if (kpiAudit) kpiAudit.textContent = String(logs.length);

    const accountsBody = document.getElementById("admin-accounts-tbody");
    if (accountsBody) {
      accountsBody.innerHTML = accounts
        .map((acc) => {
          const isSelf = acc.id === currentAccount.id;
          return `
            <tr class="border-b border-border-hairline hover:bg-surface-container-low transition-colors">
              <td class="py-3 px-3 font-telemetry-mono-bold text-xs text-text-primary whitespace-nowrap">${escapeHtml(acc.id)}</td>
              <td class="py-3 px-3 font-telemetry-mono text-xs text-primary whitespace-nowrap">${escapeHtml(acc.email || "@" + acc.username)}</td>
              <td class="py-3 px-3 text-sm font-medium text-text-primary whitespace-nowrap">${escapeHtml(acc.fullName)}</td>
              <td class="py-3 px-3 whitespace-nowrap"><span class="px-2 py-0.5 rounded-full bg-surface-container-lowest border border-border-hairline font-telemetry-mono text-[10px] uppercase">${escapeHtml(acc.role)}</span></td>
              <td class="py-3 px-3 whitespace-nowrap"><span class="px-2 py-0.5 rounded-full ${acc.status === "ACTIVE" ? "bg-emerald-500/15 text-emerald-500" : "bg-red-500/15 text-red-500"} font-telemetry-mono text-[10px]">${escapeHtml(acc.status)}</span></td>
              <td class="py-3 px-3 text-right whitespace-nowrap">
                ${
                  isSelf
                    ? `<span class="text-[10px] font-telemetry-mono text-text-secondary">YOU</span>`
                    : CORE_DEMO_IDS.has(acc.id)
                    ? `<button type="button" data-admin-action="toggle-status" data-account-id="${escapeHtml(acc.id)}" class="px-2 py-1 rounded-lg bg-surface-container-lowest border border-border-hairline text-[10px] font-telemetry-mono mr-1">${acc.status === "ACTIVE" ? "SUSPEND" : "ACTIVATE"}</button>
                       <span class="px-2 py-1 rounded-lg bg-surface-container-lowest text-[10px] font-telemetry-mono text-text-secondary">DEMO</span>`
                    : `<button type="button" data-admin-action="toggle-status" data-account-id="${escapeHtml(acc.id)}" class="px-2 py-1 rounded-lg bg-surface-container-lowest border border-border-hairline text-[10px] font-telemetry-mono mr-1">${acc.status === "ACTIVE" ? "SUSPEND" : "ACTIVATE"}</button>
                       <button type="button" data-admin-action="delete" data-account-id="${escapeHtml(acc.id)}" class="px-2 py-1 rounded-lg bg-red-500/10 text-red-500 text-[10px] font-telemetry-mono">DEL</button>`
                }
              </td>
            </tr>`;
        })
        .join("");
    }

    const auditList = document.getElementById("admin-audit-list");
    if (auditList) {
      const filterRole = (document.getElementById("admin-audit-filter") || {}).value || "all";
      const filteredLogs = filterRole === "all" ? logs : logs.filter((l) => l.role === filterRole);
      auditList.innerHTML = filteredLogs
        .slice(0, 20)
        .map(
          (entry) => `
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl bg-surface-container-lowest border border-border-hairline">
            <div class="flex items-center gap-3">
              <span class="px-2 py-0.5 rounded bg-surface-elevated border border-border-hairline font-telemetry-mono-bold text-[10px] text-primary shrink-0">${escapeHtml(entry.action)}</span>
              <span class="text-xs text-text-primary">${escapeHtml(entry.detail)}</span>
            </div>
            <span class="font-telemetry-mono text-[10px] text-text-secondary shrink-0">${escapeHtml(formatTimestamp(entry.timestamp))}</span>
          </div>`
        )
        .join("");
    }

    renderAdminAirlinesPanel();
  }

  function renderAdminAirlinesPanel() {
    const listEl = document.getElementById("admin-airlines-list");
    const countEl = document.getElementById("admin-airlines-count");
    if (!listEl) return;

    const airlines = getAirlines();
    if (countEl) countEl.textContent = `${airlines.filter((a) => a.status === "ACTIVE").length} ACTIVE · ${airlines.length} TOTAL`;

    listEl.innerHTML = airlines
      .map((air) => {
        const isCore = Boolean(air.isCore) || CORE_AIRLINE_IDS.has(air.id);
        const safeImg = sanitizeAirlineImage(air.imageSrc);
        const isActive = air.status === "ACTIVE";
        return `
          <div class="p-3.5 rounded-2xl bg-surface-container-low border border-border-hairline flex flex-col gap-3">
            <div class="flex items-center gap-3">
              <img src="${escapeHtml(safeImg)}" alt="${escapeHtml(air.name)}" onerror="this.src='images/airlines/emirates-a380.jpg'" class="w-16 h-12 rounded-xl object-cover shrink-0 border border-border-hairline" />
              <div class="min-w-0 flex-1">
                <div class="flex items-center justify-between gap-2">
                  <span class="text-sm font-bold text-text-primary truncate">${escapeHtml(air.name)}</span>
                  <span class="px-2 py-0.5 rounded-full text-[10px] font-telemetry-mono-bold ${isActive ? "bg-emerald-500/15 text-emerald-500" : "bg-red-500/15 text-red-500"} shrink-0">${escapeHtml(air.status)}</span>
                </div>
                <div class="text-xs text-text-secondary truncate mt-0.5">${escapeHtml(air.aircraft)} · ${escapeHtml(air.detail)}</div>
                <div class="font-telemetry-mono text-[10px] text-primary mt-0.5">${escapeHtml(air.badgeLabel)} · ${escapeHtml(air.flightNo)} · €${Number(air.baseFare || 150)}</div>
              </div>
            </div>
            <div class="flex items-center justify-between gap-2 pt-2 border-t border-border-hairline">
              <span class="font-telemetry-mono text-[10px] text-text-secondary">${isCore ? "PARTNER FLEET" : "CUSTOM AIRLINE"}</span>
              <div class="flex items-center gap-1.5">
                <button type="button" data-airline-action="toggle" data-airline-id="${escapeHtml(air.id)}" class="px-2.5 py-1 rounded-lg bg-surface-container-lowest border border-border-hairline text-[10px] font-telemetry-mono hover:border-primary/50">${isActive ? "PAUSE" : "ACTIVATE"}</button>
                ${
                  isCore
                    ? ""
                    : `<button type="button" data-airline-action="delete" data-airline-id="${escapeHtml(air.id)}" class="px-2.5 py-1 rounded-lg bg-red-500/10 text-red-500 text-[10px] font-telemetry-mono hover:bg-red-500/20">DEL</button>`
                }
              </div>
            </div>
          </div>`;
      })
      .join("");
  }

  function openAddAirlineModal() {
    if (!currentAccount || currentAccount.role !== "admin" || typeof window.aerolinkOpenModal !== "function") return;
    window.aerolinkOpenModal(
      "Add More Airlines",
      `<form id="add-airline-modal-form" class="space-y-3 text-xs">
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div class="sm:col-span-2">
            <label class="block font-semibold text-text-primary mb-1" for="new-airline-name">Company Name</label>
            <input id="new-airline-name" type="text" required class="aero-input w-full rounded-xl px-3 py-2 text-xs" placeholder="e.g. Turkish Airlines" />
          </div>
          <div>
            <label class="block font-semibold text-text-primary mb-1" for="new-airline-code">IATA Code</label>
            <input id="new-airline-code" type="text" required maxlength="4" class="aero-input w-full rounded-xl px-3 py-2 text-xs font-telemetry-mono uppercase" placeholder="e.g. TK" />
          </div>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label class="block font-semibold text-text-primary mb-1" for="new-airline-aircraft">Aircraft Model</label>
            <input id="new-airline-aircraft" type="text" required class="aero-input w-full rounded-xl px-3 py-2 text-xs" placeholder="e.g. Boeing 787-9" />
          </div>
          <div>
            <label class="block font-semibold text-text-primary mb-1" for="new-airline-detail">Hub / Tail / Route Note</label>
            <input id="new-airline-detail" type="text" required class="aero-input w-full rounded-xl px-3 py-2 text-xs" placeholder="e.g. TC-LLA · Istanbul Hub" />
          </div>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div>
            <label class="block font-semibold text-text-primary mb-1" for="new-airline-flight">Flight No</label>
            <input id="new-airline-flight" type="text" class="aero-input w-full rounded-xl px-3 py-2 text-xs font-telemetry-mono uppercase" placeholder="e.g. TK 1952" />
          </div>
          <div>
            <label class="block font-semibold text-text-primary mb-1" for="new-airline-fare">Base Fare (€)</label>
            <input id="new-airline-fare" type="number" min="49" max="9999" value="165" class="aero-input w-full rounded-xl px-3 py-2 text-xs font-telemetry-mono" />
          </div>
          <div>
            <label class="block font-semibold text-text-primary mb-1" for="new-airline-color">Badge Color</label>
            <select id="new-airline-color" class="aero-input w-full rounded-xl px-3 py-2 text-xs">
              <option value="bg-[#246bfd]/90|text-primary">Royal Blue</option>
              <option value="bg-emerald-600/90|text-emerald-500">Emerald Green</option>
              <option value="bg-red-600/90|text-red-500">Crimson Red</option>
              <option value="bg-amber-600/90|text-amber-500">Gold Amber</option>
              <option value="bg-sky-600/90|text-sky-400">Sky Cyan</option>
              <option value="bg-slate-800/90|text-amber-400">Obsidian Slate</option>
            </select>
          </div>
        </div>
        <div>
          <label class="block font-semibold text-text-primary mb-1" for="new-airline-preset">Aircraft Photo (Preset or Custom URL / Upload)</label>
          <select id="new-airline-preset" class="aero-input w-full rounded-xl px-3 py-2 text-xs mb-2">
            <option value="images/airlines/emirates-a380.jpg">Fleet Photo: Airbus A380 Widebody</option>
            <option value="images/airlines/qatar-a350.jpg">Fleet Photo: Airbus A350 Long-Haul</option>
            <option value="images/airlines/pia-777.jpg">Fleet Photo: Boeing 777-200ER</option>
            <option value="images/airlines/klm-jet.jpg">Fleet Photo: Boeing 737 Narrowbody</option>
            <option value="images/airlines/ba-747.jpg">Fleet Photo: Boeing 747 Queen</option>
            <option value="images/airlines/lufthansa-jet.jpg">Fleet Photo: Airbus A321 Euro Jet</option>
          </select>
          <input id="new-airline-img-url" type="url" class="aero-input w-full rounded-xl px-3 py-2 text-xs mb-2" placeholder="Optional: paste custom image URL (https://...)" />
          <label class="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-surface-container-lowest border border-dashed border-border-subtle cursor-pointer hover:border-primary/60">
            <span id="new-airline-file-label" class="text-[11px] text-text-secondary truncate">Or choose aircraft image from PC...</span>
            <span class="px-2.5 py-0.5 rounded-lg bg-primary/10 text-primary font-semibold text-[10px] shrink-0">Upload Image</span>
            <input id="new-airline-file" type="file" accept="image/*" class="hidden" />
          </label>
        </div>
        <div id="add-airline-error" class="hidden p-2.5 rounded-xl bg-red-500/10 text-red-500 text-[11px]"></div>
        <button type="submit" class="w-full py-3 rounded-xl bg-[#246bfd] hover:bg-[#1d5be0] text-white font-semibold text-xs uppercase tracking-wider shadow-[0_10px_25px_rgba(36,107,253,0.35)]">
          + Save &amp; Publish Airline Company
        </button>
      </form>`
    );

    let uploadedDataUrl = "";
    const fileInput = document.getElementById("new-airline-file");
    const fileLabel = document.getElementById("new-airline-file-label");
    if (fileInput) {
      fileInput.addEventListener("change", () => {
        const file = fileInput.files && fileInput.files[0];
        if (!file) return;
        if (fileLabel) fileLabel.textContent = `Processing ${file.name}...`;
        const reader = new FileReader();
        reader.onload = () => {
          const img = new Image();
          img.onload = () => {
            const maxW = 640;
            const scale = img.width > maxW ? maxW / img.width : 1;
            const canvas = document.createElement("canvas");
            canvas.width = Math.max(1, Math.round(img.width * scale));
            canvas.height = Math.max(1, Math.round(img.height * scale));
            const ctx = canvas.getContext("2d");
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            uploadedDataUrl = canvas.toDataURL("image/jpeg", 0.82);
            if (fileLabel) fileLabel.textContent = `Ready: ${file.name}`;
          };
          img.onerror = () => {
            if (fileLabel) fileLabel.textContent = "Could not load image, using preset/URL.";
          };
          img.src = String(reader.result || "");
        };
        reader.readAsDataURL(file);
      });
    }

    document.getElementById("add-airline-modal-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const name = (document.getElementById("new-airline-name")?.value || "").trim();
      const code = (document.getElementById("new-airline-code")?.value || "").trim().toUpperCase();
      const aircraft = (document.getElementById("new-airline-aircraft")?.value || "").trim();
      const detail = (document.getElementById("new-airline-detail")?.value || "").trim();
      const flightInput = (document.getElementById("new-airline-flight")?.value || "").trim().toUpperCase();
      const baseFareRaw = Number(document.getElementById("new-airline-fare")?.value || 165);
      const colorPair = (document.getElementById("new-airline-color")?.value || "bg-[#246bfd]/90|text-primary").split("|");
      const presetImg = document.getElementById("new-airline-preset")?.value || "images/airlines/emirates-a380.jpg";
      const customUrl = (document.getElementById("new-airline-img-url")?.value || "").trim();
      const errEl = document.getElementById("add-airline-error");

      if (!name || !code || !aircraft || !detail) {
        if (errEl) {
          errEl.textContent = "Please fill Airline Name, IATA Code, Aircraft Model, and Hub/Route details.";
          errEl.classList.remove("hidden");
        }
        return;
      }

      const airlines = getAirlines();
      const shortTag = name.split(/\s+/)[0].toUpperCase().slice(0, 10);
      const newId = `AIR-${code}-${Math.floor(100 + Math.random() * 899)}`;
      const flightNo = flightInput || `${code} ${Math.floor(101 + Math.random() * 890)}`;
      const baseFare = Math.max(49, Math.min(9999, Math.round(Number.isFinite(baseFareRaw) ? baseFareRaw : 165)));
      const chosenImg = sanitizeAirlineImage(uploadedDataUrl || customUrl || presetImg);

      airlines.push({
        id: newId,
        code,
        badgeLabel: `${shortTag} · ${code}`,
        name,
        aircraft,
        detail,
        flightNo,
        baseFare,
        badgeBg: colorPair[0] || "bg-[#246bfd]/90",
        accentText: colorPair[1] || "text-primary",
        imageSrc: chosenImg,
        status: "ACTIVE",
        isCore: false
      });

      saveAirlines(airlines);
      appendAudit(currentAccount.id, "admin", "AIRLINE_ADDED", `Added ${name} (${code} · ${aircraft})`);
      renderAdminDashboard();
      if (typeof window.aerolinkCloseModal === "function") window.aerolinkCloseModal();
      if (typeof window.aerolinkToast === "function") {
        window.aerolinkToast(`Added ${name} (${code}) to active fleet & booking flights!`);
      }
    });
  }

  // Security Console Render
  function renderSecurityConsole() {
    if (!currentAccount || (currentAccount.role !== "security" && currentAccount.role !== "admin")) return;

    const bags = getBags();
    const incidents = getIncidents();

    const statCleared = document.getElementById("sec-stat-cleared");
    const statPending = document.getElementById("sec-stat-pending");
    const statFlagged = document.getElementById("sec-stat-flagged");
    if (statCleared) statCleared.textContent = String(bags.filter((b) => b.securityState === "CLEARED").length);
    if (statPending) statPending.textContent = String(bags.filter((b) => b.securityState === "PENDING").length);
    if (statFlagged) statFlagged.textContent = String(bags.filter((b) => b.securityState === "FLAGGED").length);

    const bagTbody = document.getElementById("security-bag-tbody");
    if (bagTbody) {
      bagTbody.innerHTML = bags
        .map((bag) => {
          const badge =
            bag.securityState === "CLEARED"
              ? "bg-emerald-500/15 text-emerald-500"
              : bag.securityState === "FLAGGED"
              ? "bg-red-500/15 text-red-500"
              : "bg-amber-500/15 text-amber-500";
          return `
            <tr class="border-b border-border-hairline">
              <td class="py-3 px-3 font-telemetry-mono-bold text-xs text-text-primary whitespace-nowrap">${escapeHtml(bag.bagId)}</td>
              <td class="py-3 px-3 text-xs text-text-primary whitespace-nowrap">${escapeHtml(bag.ownerName)} <span class="text-text-secondary">(${escapeHtml(bag.flight)})</span></td>
              <td class="py-3 px-3 text-xs text-text-secondary whitespace-nowrap">${escapeHtml(bag.checkpoint)}</td>
              <td class="py-3 px-3 whitespace-nowrap"><span class="px-2 py-0.5 rounded-full font-telemetry-mono-bold text-[10px] ${badge}">${escapeHtml(bag.securityState)}</span></td>
              <td class="py-3 px-3 text-xs text-text-secondary max-w-[200px] truncate">${escapeHtml(bag.note)}</td>
              <td class="py-3 px-3 text-right whitespace-nowrap">
                <button type="button" data-sec-bag="${escapeHtml(bag.bagId)}" data-sec-status="CLEARED" class="px-2 py-1 rounded-lg bg-emerald-500/15 text-emerald-500 font-telemetry-mono-bold text-[10px] mr-1">CLEAR</button>
                <button type="button" data-sec-bag="${escapeHtml(bag.bagId)}" data-sec-status="FLAGGED" class="px-2 py-1 rounded-lg bg-red-500/15 text-red-500 font-telemetry-mono-bold text-[10px] mr-1">FLAG</button>
                <button type="button" data-sec-bag="${escapeHtml(bag.bagId)}" data-sec-status="PENDING" class="px-2 py-1 rounded-lg bg-surface-container-lowest border border-border-hairline text-text-secondary font-telemetry-mono text-[10px]">HOLD</button>
              </td>
            </tr>`;
        })
        .join("");
    }

    const incList = document.getElementById("security-incidents-list");
    if (incList) {
      incList.innerHTML = incidents
        .map(
          (inc) => `
          <div class="p-3.5 rounded-2xl bg-surface-container-lowest border border-border-hairline">
            <div class="flex items-center justify-between gap-2 mb-1">
              <span class="font-telemetry-mono-bold text-xs text-text-primary">${escapeHtml(inc.id)} · ${escapeHtml(inc.checkpoint)}</span>
              <button type="button" data-inc-toggle="${escapeHtml(inc.id)}" class="px-2.5 py-0.5 rounded-full text-[10px] font-telemetry-mono-bold ${
                inc.status === "RESOLVED" ? "bg-emerald-500/15 text-emerald-500" : "bg-amber-500/15 text-amber-500"
              }">${escapeHtml(inc.status)}</button>
            </div>
            <p class="text-xs text-text-secondary">${escapeHtml(inc.summary)}</p>
          </div>`
        )
        .join("");
    }
  }

  function enterPortal(account) {
    currentAccount = account;
    if (authGate) authGate.classList.add("hidden");
    if (appShell) appShell.classList.remove("hidden");

    buildNavigationForRole(account.role);
    renderHeaderIdentity(account);

    if (account.role === "admin") {
      if (!IS_SECURITY_PAGE) renderAdminDashboard();
      renderSecurityConsole();
    } else if (account.role === "security") {
      renderSecurityConsole();
    }

    const cfg = getActiveRoleConfig(account.role);
    window.dispatchEvent(new CustomEvent("aerolink-auth-login", { detail: { account } }));
    switchView(cfg.defaultView, true);
  }

  function exitToLoginGate() {
    if (currentAccount) {
      appendAudit(currentAccount.id, currentAccount.role, "LOGOUT", `${currentAccount.fullName} signed out`);
    }
    currentAccount = null;
    clearSession();
    renderHeaderIdentity(null);

    if (appShell) appShell.classList.add("hidden");
    if (authGate) authGate.classList.remove("hidden");
    if (loginPasswordInput) loginPasswordInput.value = "";
    clearLoginError();
    switchAuthMode("login");
    window.scrollTo({ top: 0, behavior: "auto" });
  }

  // Login Form Submit
  if (loginForm) {
    loginForm.addEventListener("submit", (e) => {
      e.preventDefault();
      clearLoginError();

      const identifier = (loginIdentifierInput ? loginIdentifierInput.value : "").trim().toLowerCase();
      const password = loginPasswordInput ? loginPasswordInput.value : "";
      const remember = Boolean(loginRememberInput && loginRememberInput.checked);

      if (!identifier || !password) {
        showLoginError("Please enter your Email / Operator ID and Password.");
        return;
      }

      const accounts = getAccounts();
      const account = accounts.find(
        (acc) =>
          acc.username.toLowerCase() === identifier ||
          acc.id.toLowerCase() === identifier ||
          (acc.email && acc.email.toLowerCase() === identifier)
      );

      if (!account) {
        appendAudit(identifier.toUpperCase(), "guest", "LOGIN_FAILED", `Unknown account: ${identifier}`);
        showLoginError(
          IS_ADMIN_PAGE || IS_SECURITY_PAGE
            ? "Invalid operator credentials. Check your Operator ID and Password."
            : "No account found. Try sophia.w@mail.com or create an account."
        );
        return;
      }

      if (!isRoleAllowedOnPage(account.role)) {
        const routeLabel = IS_ADMIN_PAGE ? "/admin" : IS_SECURITY_PAGE ? "/security" : "/";
        appendAudit(account.id, account.role, "PORTAL_BOUNDARY", `Attempted ${account.role} login on ${routeLabel}`);
        showLoginError(
          IS_ADMIN_PAGE || IS_SECURITY_PAGE
            ? "Restricted to Admin & Security operators. Use / for passenger access."
            : "Admin & Security consoles are separated from the public portal. Open /admin or /security to sign in."
        );
        return;
      }

      if (hashPassword(account.id, password) !== account.passwordHash) {
        appendAudit(account.id, account.role, "LOGIN_FAILED", `Invalid password for ${identifier}`);
        showLoginError("Incorrect password for this account.");
        return;
      }

      if (account.status !== "ACTIVE") {
        showLoginError("This account has been suspended by Admin.");
        return;
      }

      account.lastLogin = new Date().toISOString();
      saveAccounts(accounts);
      saveSession(account, remember);
      appendAudit(account.id, account.role, "LOGIN_SUCCESS", `Authenticated ${account.fullName}`);
      enterPortal(account);
    });
  }

  // Registration Form Submit (Screen 3)
  if (registerForm) {
    registerForm.addEventListener("submit", (e) => {
      e.preventDefault();
      clearRegisterError();

      const fullName = (document.getElementById("reg-fullname")?.value || "").trim();
      const email = (document.getElementById("reg-email")?.value || "").trim().toLowerCase();
      const password = regPasswordInput ? regPasswordInput.value : "";
      const termsChecked = Boolean(document.getElementById("reg-terms")?.checked);

      if (!fullName) {
        showRegisterError("Please enter your full name as printed on your passport.");
        return;
      }
      if (!email || !email.includes("@")) {
        showRegisterError("Please enter a valid email address.");
        return;
      }
      if (password.length < 8 || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) {
        showRegisterError("Password must have 8+ characters, 1 uppercase letter, and 1 number.");
        return;
      }
      if (!termsChecked) {
        showRegisterError("Please accept the AEROLINK conditions of carriage and privacy policy.");
        return;
      }

      const accounts = getAccounts();
      if (accounts.some((a) => (a.email && a.email.toLowerCase() === email) || a.username.toLowerCase() === email)) {
        showRegisterError("An account with this email already exists. Please sign in.");
        return;
      }

      const newId = `AX-${Math.floor(5000 + Math.random() * 4900)}`;
      const username = email.split("@")[0].replace(/[^a-z0-9._-]/g, "") || newId.toLowerCase();
      const newAccount = {
        id: newId,
        username,
        email,
        passwordHash: hashPassword(newId, password),
        fullName,
        role: "user",
        tier: "GOLD",
        points: 1200,
        memberNo: `AX ${Math.floor(1000 + Math.random() * 8999)} ${Math.floor(1000 + Math.random() * 8999)}`,
        memberSince: "2026",
        status: "ACTIVE",
        assignedFlight: "AX 412 · AMS ➔ LIS",
        assignedBag: "0412 2481",
        gate: "D14",
        seat: "12A",
        createdAt: new Date().toISOString(),
        lastLogin: new Date().toISOString()
      };

      accounts.push(newAccount);
      saveAccounts(accounts);
      saveSession(newAccount, true);
      appendAudit(newId, "user", "USER_REGISTERED", `New member account created (${email})`);
      registerForm.reset();
      updatePasswordStrengthMeter("");
      enterPortal(newAccount);
      if (typeof window.aerolinkToast === "function") {
        window.aerolinkToast(`Welcome aboard, ${fullName}! +1,200 welcome points added.`);
      }
    });
  }

  // Auth navigation toggles & eye icons
  document.getElementById("auth-tab-register")?.addEventListener("click", () => switchAuthMode("register"));
  document.getElementById("auth-tab-login")?.addEventListener("click", () => switchAuthMode("login"));
  document.getElementById("auth-back-to-login")?.addEventListener("click", () => switchAuthMode("login"));

  if (togglePwdBtn && loginPasswordInput) {
    togglePwdBtn.addEventListener("click", () => {
      const show = loginPasswordInput.type === "password";
      loginPasswordInput.type = show ? "text" : "password";
      if (togglePwdIcon) togglePwdIcon.textContent = show ? "visibility_off" : "visibility";
    });
  }

  if (regTogglePwdBtn && regPasswordInput) {
    regTogglePwdBtn.addEventListener("click", () => {
      const show = regPasswordInput.type === "password";
      regPasswordInput.type = show ? "text" : "password";
      if (regTogglePwdIcon) regTogglePwdIcon.textContent = show ? "visibility_off" : "visibility";
    });
  }

  // Quick-fill cards
  document.querySelectorAll("[data-fill-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      switchAuthMode("login");
      if (loginIdentifierInput) loginIdentifierInput.value = btn.getAttribute("data-fill-id") || "";
      if (loginPasswordInput) loginPasswordInput.value = btn.getAttribute("data-fill-pass") || "";
      clearLoginError();
      if (loginIdentifierInput) loginIdentifierInput.focus();
    });
  });

  // Social & Face ID Sign-In (Animated Biometric Modal -> Sophia Williams)
  function signInAsSophiaDemo(methodLabel) {
    const accounts = getAccounts();
    const sophia = accounts.find((a) => a.id === "AX-4471") || accounts[0];
    if (!sophia) return;
    sophia.lastLogin = new Date().toISOString();
    saveAccounts(accounts);
    saveSession(sophia, true);
    appendAudit(sophia.id, sophia.role, "BIOMETRIC_LOGIN", `Authenticated via ${methodLabel}`);
    enterPortal(sophia);
  }

  document.getElementById("faceid-login-btn")?.addEventListener("click", () => {
    if (typeof window.aerolinkOpenModal !== "function") {
      signInAsSophiaDemo("Face ID");
      return;
    }
    window.aerolinkOpenModal(
      "Face ID Verification",
      `<div class="flex flex-col items-center py-4 text-center">
        <div class="relative w-24 h-24 rounded-3xl bg-[#0b1120] border border-sky-500/40 flex items-center justify-center overflow-hidden mb-4">
          <span class="material-symbols-outlined text-5xl text-sky-400">face</span>
          <div class="absolute inset-x-2 h-0.5 bg-sky-400 shadow-[0_0_12px_#38bdf8] biometric-scan-line"></div>
        </div>
        <div class="text-sm font-bold text-text-primary">Scanning biometric profile...</div>
        <div class="text-xs text-text-secondary mt-1">Verifying Sophia Williams (AX 4471 8820)</div>
      </div>`
    );
    setTimeout(() => {
      if (typeof window.aerolinkCloseModal === "function") window.aerolinkCloseModal();
      signInAsSophiaDemo("Face ID");
      if (typeof window.aerolinkToast === "function") window.aerolinkToast("Face ID verified · Welcome back, Sophia");
    }, 1150);
  });

  document.querySelectorAll("[data-social-login]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const provider = btn.getAttribute("data-social-login") || "SSO";
      signInAsSophiaDemo(provider);
      if (typeof window.aerolinkToast === "function") {
        window.aerolinkToast(`Signed in with ${provider} as Sophia Williams`);
      }
    });
  });

  document.getElementById("forgot-password-btn")?.addEventListener("click", () => {
    if (typeof window.aerolinkOpenModal !== "function") return;
    window.aerolinkOpenModal(
      "Reset Password",
      `<div class="space-y-4">
        <p class="text-xs text-text-secondary leading-relaxed">
          Enter your AEROLINK email to receive a one-time sign-in link, or use a demo account from the quick-fill panel.
        </p>
        <input id="forgot-email-input" type="email" class="aero-input w-full rounded-xl px-3.5 py-2.5 text-sm" placeholder="sophia.w@mail.com" value="sophia.w@mail.com" />
        <button id="forgot-send-btn" type="button" class="w-full py-3 rounded-xl bg-[#246bfd] text-white font-semibold text-sm">Send Recovery Link</button>
      </div>`
    );
    document.getElementById("forgot-send-btn")?.addEventListener("click", () => {
      window.aerolinkCloseModal();
      window.aerolinkToast("Recovery link sent! Demo password: Aero@2026");
    });
  });

  // Global view navigation handler (Top pills, Bottom dock, Quick action tiles, Header Brand/Profile)
  document.addEventListener("click", (e) => {
    const trigger = e.target.closest("[data-nav-view]");
    if (!trigger) return;
    const view = trigger.getAttribute("data-nav-view");
    if (view) switchView(view, true);
  });

  document.getElementById("brand-home-btn")?.addEventListener("click", () => {
    if (currentAccount) switchView(ROLE_CONFIG[currentAccount.role]?.defaultView || "trips", true);
  });
  document.getElementById("header-profile-btn")?.addEventListener("click", () => {
    if (currentAccount) switchView("me", true);
  });

  signOutBtn?.addEventListener("click", exitToLoginGate);
  document.getElementById("me-signout-btn")?.addEventListener("click", exitToLoginGate);

  // Admin Create Account & Table Actions
  document.getElementById("admin-create-account-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!currentAccount || currentAccount.role !== "admin") return;

    const role = document.getElementById("admin-new-role")?.value || "user";
    const customId = (document.getElementById("admin-new-id")?.value || "").trim().toUpperCase();
    const username = (document.getElementById("admin-new-username")?.value || "").trim().toLowerCase();
    const fullName = (document.getElementById("admin-new-name")?.value || "").trim();
    const password = document.getElementById("admin-new-password")?.value || "";
    const flight = (document.getElementById("admin-new-flight")?.value || "").trim();
    const feedback = document.getElementById("admin-create-feedback");

    if (!username || !fullName || password.length < 4) {
      if (feedback) feedback.textContent = "Provide name, username, and password (min 4 chars).";
      return;
    }

    const accounts = getAccounts();
    const prefix = role === "admin" ? "ADM" : role === "security" ? "SEC" : "AX";
    const generatedId = customId || `${prefix}-${Math.floor(300 + Math.random() * 699)}`;
    if (accounts.some((a) => a.id.toLowerCase() === generatedId.toLowerCase() || a.username.toLowerCase() === username)) {
      if (feedback) feedback.textContent = "ID or username already exists.";
      return;
    }

    accounts.push({
      id: generatedId,
      username,
      email: username.includes("@") ? username : `${username}@aerolink.aero`,
      passwordHash: hashPassword(generatedId, password),
      fullName,
      role,
      tier: "GOLD",
      points: 5000,
      memberNo: generatedId,
      memberSince: "2026",
      status: "ACTIVE",
      assignedFlight: flight || "AX 412 · AMS ➔ LIS",
      assignedBag: "0412 2481",
      gate: "D14",
      seat: "12A",
      createdAt: new Date().toISOString(),
      lastLogin: null
    });
    saveAccounts(accounts);
    appendAudit(currentAccount.id, "admin", "ACCOUNT_CREATED", `Created ${role.toUpperCase()} ${generatedId}`);
    e.target.reset();
    if (feedback) feedback.textContent = `Account ${generatedId} created!`;
    renderAdminDashboard();
  });

  document.getElementById("admin-accounts-tbody")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-admin-action]");
    if (!btn || !currentAccount || currentAccount.role !== "admin") return;
    const action = btn.getAttribute("data-admin-action");
    const targetId = btn.getAttribute("data-account-id");
    const accounts = getAccounts();
    const target = accounts.find((a) => a.id === targetId);
    if (!target || target.id === currentAccount.id) return;

    if (action === "toggle-status") {
      target.status = target.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
      saveAccounts(accounts);
      appendAudit(currentAccount.id, "admin", "ACCOUNT_STATUS", `${target.id} -> ${target.status}`);
      renderAdminDashboard();
    } else if (action === "delete" && !CORE_DEMO_IDS.has(targetId)) {
      saveAccounts(accounts.filter((a) => a.id !== targetId));
      appendAudit(currentAccount.id, "admin", "ACCOUNT_DELETED", `Removed ${target.id}`);
      renderAdminDashboard();
    }
  });

  document.getElementById("admin-audit-filter")?.addEventListener("change", renderAdminDashboard);
  document.getElementById("admin-add-airline-btn")?.addEventListener("click", openAddAirlineModal);
  document.getElementById("admin-add-airline-top-btn")?.addEventListener("click", openAddAirlineModal);

  document.getElementById("admin-airlines-list")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-airline-action]");
    if (!btn || !currentAccount || currentAccount.role !== "admin") return;
    const action = btn.getAttribute("data-airline-action");
    const targetId = btn.getAttribute("data-airline-id");
    const airlines = getAirlines();
    const target = airlines.find((a) => a.id === targetId);
    if (!target) return;

    if (action === "toggle") {
      target.status = target.status === "ACTIVE" ? "PAUSED" : "ACTIVE";
      saveAirlines(airlines);
      appendAudit(currentAccount.id, "admin", "AIRLINE_STATUS", `${target.name} (${target.code}) -> ${target.status}`);
      renderAdminDashboard();
    } else if (action === "delete" && !target.isCore && !CORE_AIRLINE_IDS.has(targetId)) {
      saveAirlines(airlines.filter((a) => a.id !== targetId));
      appendAudit(currentAccount.id, "admin", "AIRLINE_DELETED", `Removed ${target.name} (${target.code})`);
      renderAdminDashboard();
    }
  });

  // Security Actions
  document.getElementById("security-bag-tbody")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-sec-bag]");
    if (!btn || !currentAccount || (currentAccount.role !== "security" && currentAccount.role !== "admin")) return;
    const bagId = btn.getAttribute("data-sec-bag");
    const nextState = btn.getAttribute("data-sec-status");
    const bags = getBags();
    const bag = bags.find((b) => b.bagId === bagId);
    if (!bag) return;
    bag.securityState = nextState;
    bag.status = nextState === "CLEARED" ? "ON BOARD" : nextState === "FLAGGED" ? "HOLD" : "SCREENING";
    bag.updatedBy = currentAccount.id;
    bag.updatedAt = new Date().toISOString();
    bag.note = `Updated to ${nextState} by ${currentAccount.id}`;
    saveBags(bags);
    appendAudit(currentAccount.id, currentAccount.role, `BAG_${nextState}`, `${bag.bagId} marked ${nextState}`);
    renderSecurityConsole();
    if (currentAccount.role === "admin") renderAdminDashboard();
  });

  document.getElementById("security-verify-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const query = (document.getElementById("security-verify-input")?.value || "").trim().toLowerCase();
    const resEl = document.getElementById("security-verify-result");
    if (!query || !resEl) return;
    const acc = getAccounts().find((a) => a.id.toLowerCase() === query || a.username.toLowerCase() === query);
    const bag = getBags().find((b) => b.bagId.toLowerCase() === query || b.ownerId.toLowerCase() === query);
    if (!acc && !bag) {
      resEl.innerHTML = `<div class="p-3 rounded-xl bg-red-500/10 text-red-500 text-xs font-telemetry-mono">No record for "${escapeHtml(query)}".</div>`;
      return;
    }
    resEl.innerHTML = `<div class="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs">
      <div class="font-bold text-emerald-600 dark:text-emerald-400">VERIFIED CLEARANCE</div>
      ${acc ? `<div>${escapeHtml(acc.fullName)} (${escapeHtml(acc.id)}) · ${escapeHtml(acc.assignedFlight)}</div>` : ""}
      ${bag ? `<div>Bag ${escapeHtml(bag.bagId)} · ${escapeHtml(bag.securityState)}</div>` : ""}
    </div>`;
  });

  document.getElementById("security-incident-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!currentAccount || (currentAccount.role !== "security" && currentAccount.role !== "admin")) return;
    const checkpoint = (document.getElementById("sec-inc-checkpoint")?.value || "").trim();
    const severity = document.getElementById("sec-inc-severity")?.value || "MEDIUM";
    const summary = (document.getElementById("sec-inc-summary")?.value || "").trim();
    if (!checkpoint || !summary) return;
    const incidents = getIncidents();
    incidents.unshift({
      id: "INC-" + Math.floor(905 + Math.random() * 90),
      checkpoint,
      severity,
      status: "OPEN",
      reportedBy: currentAccount.id,
      timestamp: new Date().toISOString(),
      summary
    });
    saveIncidents(incidents);
    e.target.reset();
    renderSecurityConsole();
    if (currentAccount.role === "admin") renderAdminDashboard();
  });

  document.getElementById("security-incidents-list")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-inc-toggle]");
    if (!btn || !currentAccount) return;
    const id = btn.getAttribute("data-inc-toggle");
    const incidents = getIncidents();
    const inc = incidents.find((i) => i.id === id);
    if (!inc) return;
    const order = ["OPEN", "INVESTIGATING", "RESOLVED"];
    inc.status = order[(order.indexOf(inc.status) + 1) % order.length];
    saveIncidents(incidents);
    renderSecurityConsole();
    if (currentAccount.role === "admin") renderAdminDashboard();
  });

  // Expose APIs for aerolink-app.js
  window.aerolinkSwitchView = switchView;
  window.aerolinkGetCurrentAccount = () => currentAccount;
  window.aerolinkUpdateAccountData = (mutator) => {
    if (!currentAccount) return;
    const accounts = getAccounts();
    const idx = accounts.findIndex((a) => a.id === currentAccount.id);
    if (idx < 0) return;
    mutator(accounts[idx]);
    currentAccount = accounts[idx];
    saveAccounts(accounts);
    renderHeaderIdentity(currentAccount);
  };
  window.aerolinkGetBags = getBags;
  window.aerolinkGetAirlines = getAirlines;

  // Fallback modal & toast for standalone /admin portal (when aerolink-app.js is not loaded)
  if (typeof window.aerolinkOpenModal !== "function") {
    const backdrop = document.getElementById("aero-modal-backdrop");
    const titleEl = document.getElementById("aero-modal-title");
    const bodyEl = document.getElementById("aero-modal-body");
    const closeBtn = document.getElementById("aero-modal-close");
    window.aerolinkCloseModal = () => {
      if (!backdrop) return;
      backdrop.classList.add("hidden");
      backdrop.classList.remove("flex");
    };
    window.aerolinkOpenModal = (title, htmlContent) => {
      if (!backdrop || !titleEl || !bodyEl) return;
      titleEl.textContent = title;
      bodyEl.innerHTML = htmlContent;
      backdrop.classList.remove("hidden");
      backdrop.classList.add("flex");
    };
    closeBtn?.addEventListener("click", window.aerolinkCloseModal);
    backdrop?.addEventListener("click", (e) => {
      if (e.target === backdrop) window.aerolinkCloseModal();
    });
  }

  if (typeof window.aerolinkToast !== "function") {
    const toastEl = document.getElementById("aero-toast");
    const toastText = document.getElementById("aero-toast-text");
    let toastTimer = null;
    window.aerolinkToast = (msg) => {
      if (!toastEl || !toastText) return;
      toastText.textContent = msg;
      toastEl.classList.remove("hidden");
      toastEl.classList.add("flex");
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        toastEl.classList.add("hidden");
        toastEl.classList.remove("flex");
      }, 3200);
    };
  }

  // Boot
  getAccounts();
  getBags();
  getIncidents();
  getAuditLogs();

  const existingSession = getStoredSession();
  if (existingSession) {
    enterPortal(existingSession);
  } else {
    renderHeaderIdentity(null);
  }
})();
