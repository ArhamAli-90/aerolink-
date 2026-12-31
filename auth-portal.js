/**
 * AEROLINK Authentication, Role-Based Routing & Operations Portal Engine
 * Accounts, passwords, sessions and permissions live on the server (backend/). This file only
 * shows what the server returned; hiding a button here is never what protects the data.
 * One login form for every role: the account decides whether the passenger app,
 * /admin or /security opens. Also handles self-registration, the public website's
 * login/signup routes (#login, #signup) and resuming an action after login,
 * multi-view switching across Trips / Book / Track / Bags / Airport / Pass / Me / 3D Flight,
 * and Admin / Security consoles.
 */
(function initAerolinkPortal() {
  "use strict";

  const api = window.aerolinkApi;
  const SIGNED_IN_HINT = "aerolink_signed_in";
  const NOTICE_KEY = "aerolink_notice";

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

  function formatTimestamp(time) {
    if (!time) return "NEVER";
    try {
      const date = new Date(time);
      return date.toLocaleString("en-GB", {
        month: "short",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false
      });
    } catch (_) {
      return String(time);
    }
  }

  function sanitizeAirlineImage(raw) {
    const val = String(raw || "").trim();
    if (/^images\/airlines\/[a-z0-9._-]+$/i.test(val)) return val;
    if (/^https?:\/\//i.test(val)) return val;
    if (/^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(val)) return val;
    return "images/airlines/emirates-a380.jpg";
  }

  // What the server last returned for this account. Empty when signed out.
  let currentAccount = null;
  let travellerState = null;
  let staffData = { accounts: [], audit: [], auditCount: 0, bags: [], incidents: [] };
  let airlines = [];

  const getAirlines = () => airlines;

  async function loadAirlines() {
    airlines = await api.get("/api/airlines");
    window.dispatchEvent(new CustomEvent("aerolink-airlines-updated", { detail: { airlines } }));
  }

  // Every traveller call answers with the account's full, fresh state.
  function applyState(state) {
    travellerState = state;
    currentAccount = state.account;
    renderHeaderIdentity(currentAccount);
  }

  const toast = (message) => window.aerolinkToast?.(message);

  /** Runs a server call. Shows the reason when it fails. Returns the answer, or null. */
  async function attempt(work) {
    try {
      return await work();
    } catch (error) {
      if (error.status !== 401) toast(error.message);
      return null;
    }
  }

  // Blocks double clicks while a form is being sent.
  async function whileBusy(form, work) {
    const button = form.querySelector('[type="submit"]');
    if (button?.disabled) return;
    if (button) button.disabled = true;
    try {
      await work();
    } finally {
      if (button) button.disabled = false;
    }
  }

  function isRoleAllowedOnPage(role) {
    if (IS_ADMIN_PAGE) return role === "admin";
    if (IS_SECURITY_PAGE) return role === "security";
    return role === "user";
  }

  function getActiveRoleConfig(role) {
    if (IS_SECURITY_PAGE) return ROLE_CONFIG.security;
    return ROLE_CONFIG[role] || ROLE_CONFIG.user;
  }

  const PAGE_BY_ROLE = { user: "index.html", admin: "admin.html", security: "security.html" };

  function setSignedInHint(on) {
    try {
      if (on) localStorage.setItem(SIGNED_IN_HINT, "1");
      else localStorage.removeItem(SIGNED_IN_HINT);
    } catch (_) {}
  }

  // Role Navigation Profiles
  const ROLE_CONFIG = {
    user: {
      label: "GOLD · PASSENGER",
      badgeClass: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/35",
      dotClass: "bg-amber-500",
      navItems: [
        { view: "trips", label: "My trips" },
        { view: "book", label: "Book a flight" },
        { view: "me", label: "Account" }
      ],
      defaultView: "trips"
    },
    security: {
      label: "SECURITY · OPS",
      badgeClass: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/40",
      dotClass: "bg-amber-500",
      navItems: [
        { view: "security", label: "Security desk" },
        { view: "trips", label: "My trips" },
        { view: "book", label: "Book a flight" },
        { view: "me", label: "Account" }
      ],
      defaultView: "security"
    },
    admin: {
      label: "ADMIN · COMMANDER",
      badgeClass: "bg-primary/15 text-primary border-primary/40",
      dotClass: "bg-primary",
      navItems: [
        { view: "admin", label: "Admin" },
        { view: "security", label: "Security desk" },
        { view: "trips", label: "My trips" },
        { view: "book", label: "Book a flight" },
        { view: "me", label: "Account" }
      ],
      defaultView: "admin"
    }
  };

  const VIEW_ELEMENT_MAP = {
    trips: "view-trips",
    book: "view-book",
    seats: "view-seats",
    pass: "view-pass",
    track: "view-track",
    bags: "view-bags",
    airport: "view-airport",
    me: "view-me",
    experience: "view-experience",
    admin: "admin-console",
    security: "security-console"
  };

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
  const guestNav = document.getElementById("guest-nav");
  const publicSite = document.getElementById("public-site");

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

  // Screens about one booked trip, or opened from My trips, belong to the "My trips" menu item.
  const MENU_ITEM = { seats: "trips", airport: "trips", pass: "trips", track: "trips", bags: "trips", experience: "trips" };

  function updateNavHighlights(viewKey) {
    const menuItem = MENU_ITEM[viewKey] || viewKey;
    // Desktop header pills
    document.querySelectorAll(".top-nav-pill").forEach((pill) => {
      const isMatch = pill.getAttribute("data-nav-view") === menuItem;
      if (isMatch) {
        pill.className =
          "top-nav-pill px-2.5 xl:px-3.5 py-1.5 rounded-full text-[11px] xl:text-xs font-semibold transition-all bg-[#246bfd] text-white shadow-[0_4px_14px_rgba(36,107,253,0.4)] whitespace-nowrap";
      } else {
        pill.className =
          "top-nav-pill px-2.5 xl:px-3.5 py-1.5 rounded-full text-[11px] xl:text-xs font-semibold transition-all text-text-secondary hover:text-text-primary hover:bg-surface-variant/50 whitespace-nowrap";
      }
    });

    document.querySelectorAll(".dock-tab").forEach((tab) => {
      const isMatch = tab.getAttribute("data-nav-view") === menuItem;
      tab.classList.toggle("text-primary", isMatch);
      tab.classList.toggle("font-bold", isMatch);
      tab.classList.toggle("text-text-secondary", !isMatch);
    });
  }

  function switchView(viewKey, shouldScrollTop = true) {
    if (!currentAccount) return;
    if (typeof window.aerolinkViewGuard === "function") viewKey = window.aerolinkViewGuard(viewKey) || viewKey;
    const targetId = VIEW_ELEMENT_MAP[viewKey] || VIEW_ELEMENT_MAP.trips;

    // Protect admin/security views from non-authorized roles
    if (viewKey === "admin" && currentAccount.role !== "admin") return;
    if (viewKey === "security" && currentAccount.role !== "security" && currentAccount.role !== "admin") return;

    const targetEl = document.getElementById(targetId);
    if (viewKey === currentView && targetEl && !targetEl.classList.contains("hidden")) {
      if (shouldScrollTop && window.scrollY > 4) window.scrollTo({ top: 0, behavior: "auto" });
      return;
    }

    currentView = viewKey;
    document.querySelectorAll(".app-view").forEach((el) => {
      if (el !== targetEl) el.classList.add("hidden");
    });

    if (targetEl) {
      targetEl.classList.remove("hidden");
    }

    updateNavHighlights(viewKey);

    if (viewKey === "admin" && currentAccount.role === "admin") {
      renderAdminDashboard();
      refreshStaff();
    } else if (viewKey === "security" && (currentAccount.role === "security" || currentAccount.role === "admin")) {
      renderSecurityConsole();
      refreshStaff();
    }

    if (viewKey === "experience" && typeof window.aerolinkRefreshViewport === "function") {
      requestAnimationFrame(() => window.aerolinkRefreshViewport());
    }

    window.dispatchEvent(new CustomEvent("aerolink-view-change", { detail: { view: viewKey, account: currentAccount } }));

    if (shouldScrollTop && window.scrollY > 0) {
      window.scrollTo({ top: 0, behavior: "auto" });
    }
  }

  // A signed-in staff member looking at the public website.
  let staffVisitor = null;

  function renderHeaderIdentity(account) {
    if (!account) {
      if (mainNav) {
        mainNav.classList.remove("md:flex", "flex");
        mainNav.classList.add("hidden");
      }
      setDisplayClass(authUserCluster, false, "flex");
      setDisplayClass(guestAuthPill, true);
      setDisplayClass(guestNav, true);
      const dash = document.getElementById("staff-dashboard-link");
      if (dash && staffVisitor) dash.href = PAGE_BY_ROLE[staffVisitor.role];
      setDisplayClass(dash, Boolean(staffVisitor));
      setDisplayClass(document.getElementById("header-login-btn"), !staffVisitor);
      setDisplayClass(document.getElementById("header-signup-btn"), !staffVisitor);
      return;
    }

    const cfg = ROLE_CONFIG[account.role] || ROLE_CONFIG.user;
    if (mainNav) {
      mainNav.classList.add("md:flex");
    }
    setDisplayClass(authUserCluster, true, "flex");
    setDisplayClass(guestAuthPill, false);
    setDisplayClass(guestNav, false);

    if (navUserInitials) navUserInitials.textContent = getInitials(account.fullName);
    if (navUserName) navUserName.textContent = account.fullName;
    if (navUserId) navUserId.textContent = account.memberNo || account.id;
    if (navRoleBadge) {
      navRoleBadge.className = `hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border font-telemetry-mono-bold text-[10px] tracking-wider ${cfg.badgeClass}`;
      navRoleBadge.innerHTML = `<span class="w-1.5 h-1.5 rounded-full ${cfg.dotClass} animate-pulse"></span><span>${escapeHtml(account.role === "user" ? `${account.tier || "MEMBER"} · PASSENGER` : cfg.label)}</span>`;
    }
  }

  async function refreshStaff() {
    const isAdmin = currentAccount?.role === "admin";
    const fresh = await attempt(async () => ({
      ...(await api.get("/api/staff/operations")),
      ...(isAdmin ? await api.get("/api/admin/overview") : {})
    }));
    if (!fresh || !currentAccount) return;
    staffData = { ...staffData, ...fresh };
    renderAdminDashboard();
    renderSecurityConsole();
  }

  // Runs a staff change on the server, then shows the result everyone else would see.
  async function staffAction(work) {
    const done = await attempt(work);
    await refreshStaff();
    return done;
  }

  // ================= STAFF SCREENS =================
  const ROLE_NAME = { user: "Passenger", security: "Security officer", admin: "Admin" };
  const AUDIT_TEXT = {
    LOGIN_SUCCESS: "Logged in", LOGIN_FAILED: "Failed login", LOGOUT: "Logged out", ACCESS_DENIED: "Tried to open something not allowed",
    USER_REGISTERED: "Created their own account", PASSWORD_CHANGED: "Changed their password", TRIP_BOOKED: "Booked a trip", POINTS_REDEEMED: "Spent points",
    BAG_CLEARED: "Cleared a bag", BAG_FLAGGED: "Stopped a bag", BAG_PENDING: "Sent a bag back for checking", VERIFY_LOOKUP: "Looked up a passenger or bag",
    INCIDENT_OPENED: "Reported a problem", INCIDENT_UPDATED: "Updated a problem",
    ACCOUNT_CREATED: "Added a person", ACCOUNT_STATUS: "Changed who can log in", PASSWORD_RESET: "Set a new password for someone", ACCOUNT_DELETED: "Deleted a person",
    AIRLINE_ADDED: "Added an airline", AIRLINE_STATUS: "Changed an airline", AIRLINE_DELETED: "Deleted an airline"
  };
  const AUDIT_PAGE = 20;
  let auditShown = AUDIT_PAGE;

  const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const emptyRow = (text) => `<li class="staff-empty">${escapeHtml(text)}</li>`;
  const setHtml = (id, html) => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = html;
  };
  const setLabel = (id, text) => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  };

  function nowCard({ calm, title, text, action = "" }) {
    return `
      <section class="staff-now ${calm ? "is-calm" : ""}">
        <span class="material-symbols-outlined" aria-hidden="true">${calm ? "check_circle" : "error"}</span>
        <div><strong>${escapeHtml(title)}</strong><p>${escapeHtml(text)}</p></div>
        ${action}
      </section>`;
  }

  // What is waiting for staff, worst first.
  function openWork() {
    const stopped = staffData.bags.filter((b) => b.securityState === "FLAGGED");
    const waiting = staffData.bags.filter((b) => b.securityState === "PENDING");
    const problems = staffData.incidents.filter((i) => i.status !== "RESOLVED");
    return { stopped, waiting, problems, urgent: problems.filter((i) => i.severity === "HIGH" && i.status === "OPEN") };
  }

  function renderAdminDashboard() {
    if (!currentAccount || currentAccount.role !== "admin") return;
    const { accounts, audit: logs } = staffData;

    const { stopped, waiting, problems } = openWork();
    const bags = stopped.length + waiting.length;
    const parts = [problems.length && plural(problems.length, "open problem"), bags && plural(bags, "bag") + " waiting for a decision"].filter(Boolean);
    setHtml(
      "admin-now",
      parts.length
        ? nowCard({ title: "The security desk needs attention", text: `${parts.join(" and ")}.`, action: `<button class="site-btn site-btn-light" data-nav-view="security" type="button">Open security desk</button>` })
        : nowCard({ calm: true, title: "Nothing needs you right now", text: "No open problems and no bags waiting." })
    );

    const query = (document.getElementById("admin-people-search")?.value || "").trim().toLowerCase();
    const role = document.getElementById("admin-people-role")?.value || "all";
    const people = accounts.filter(
      (a) => (role === "all" || a.role === role) && (!query || [a.fullName, a.email, a.username, a.id].some((v) => String(v || "").toLowerCase().includes(query)))
    );
    setHtml(
      "admin-people-list",
      people
        .map((acc) => {
          const isSelf = acc.id === currentAccount.id;
          const active = acc.status === "ACTIVE";
          const button = (action, label, extra = "") => `<button class="${extra}" data-admin-action="${action}" data-account-id="${escapeHtml(acc.id)}" type="button">${label}</button>`;
          return `
          <li>
            <div class="staff-main">
              <strong>${escapeHtml(acc.fullName)}${isSelf ? " (you)" : ""}</strong>
              <small>${escapeHtml(acc.email || acc.username)}</small>
              <small>${escapeHtml(ROLE_NAME[acc.role] || acc.role)}, ${escapeHtml(acc.id)}</small>
            </div>
            <span class="staff-state ${active ? "is-ok" : "is-bad"}">${active ? "Can log in" : "Blocked"}</span>
            <div class="staff-buttons">
              ${isSelf ? "" : button("reset-password", "New password") + button("toggle-status", active ? "Block" : "Unblock") + (acc.isCore ? "" : button("delete", "Delete", "is-danger"))}
            </div>
          </li>`;
        })
        .join("") || emptyRow("Nobody matches. Try another name, or choose Everyone.")
    );

    const filter = document.getElementById("admin-audit-filter")?.value || "all";
    const shown = logs.filter((l) => filter === "all" || (filter === "failed" ? ["LOGIN_FAILED", "ACCESS_DENIED"].includes(l.action) : l.role === filter));
    const nameOf = (id) => accounts.find((a) => a.id === id)?.fullName || (id === "UNKNOWN" ? "Someone without an account" : id);
    setHtml(
      "admin-audit-list",
      shown
        .slice(0, auditShown)
        .map(
          (entry) => `
          <li>
            <div class="staff-main"><strong>${escapeHtml(AUDIT_TEXT[entry.action] || entry.action)}</strong><small>${escapeHtml(entry.detail)}</small></div>
            <span class="staff-who">${escapeHtml(nameOf(entry.actorId))}<br />${escapeHtml(formatTimestamp(entry.createdAt))}</span>
          </li>`
        )
        .join("") || emptyRow("Nothing here yet.")
    );
    document.getElementById("admin-audit-more")?.classList.toggle("hidden", shown.length <= auditShown);

    renderAdminAirlinesPanel();
  }

  function renderAdminAirlinesPanel() {
    setHtml(
      "admin-airlines-list",
      airlines
        .map((air) => {
          const active = air.status === "ACTIVE";
          const button = (action, label, extra = "") => `<button class="${extra}" data-airline-action="${action}" data-airline-id="${escapeHtml(air.id)}" type="button">${label}</button>`;
          return `
          <li>
            <img src="${escapeHtml(sanitizeAirlineImage(air.imageSrc))}" alt="" data-plane-img />
            <div class="staff-main">
              <strong>${escapeHtml(air.name)}</strong>
              <small>Flight ${escapeHtml(air.flightNo)}, ${escapeHtml(air.aircraft)}</small>
              <small>Base fare €${Number(air.baseFare || 150)}</small>
            </div>
            <span class="staff-state ${active ? "is-ok" : "is-wait"}">${active ? "On sale" : "Paused"}</span>
            <div class="staff-buttons">${button("toggle", active ? "Pause" : "Put on sale")}${air.isCore ? "" : button("delete", "Delete", "is-danger")}</div>
          </li>`;
        })
        .join("")
    );
  }

  function openAddAirlineModal() {
    if (!currentAccount || currentAccount.role !== "admin" || typeof window.aerolinkOpenModal !== "function") return;
    window.aerolinkOpenModal(
      "Add an airline",
      `<form id="add-airline-modal-form" class="space-y-3 text-xs">
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div class="sm:col-span-2">
            <label class="block font-semibold text-text-primary mb-1" for="new-airline-name">Airline name</label>
            <input id="new-airline-name" type="text" required class="aero-input w-full rounded-xl px-3 py-2 text-xs" placeholder="e.g. Turkish Airlines" />
          </div>
          <div>
            <label class="block font-semibold text-text-primary mb-1" for="new-airline-code">Airline code</label>
            <input id="new-airline-code" type="text" required maxlength="4" class="aero-input w-full rounded-xl px-3 py-2 text-xs font-telemetry-mono uppercase" placeholder="e.g. TK" />
          </div>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label class="block font-semibold text-text-primary mb-1" for="new-airline-aircraft">Aircraft</label>
            <input id="new-airline-aircraft" type="text" required class="aero-input w-full rounded-xl px-3 py-2 text-xs" placeholder="e.g. Boeing 787-9" />
          </div>
          <div>
            <label class="block font-semibold text-text-primary mb-1" for="new-airline-detail">Home airport or route</label>
            <input id="new-airline-detail" type="text" required class="aero-input w-full rounded-xl px-3 py-2 text-xs" placeholder="e.g. Istanbul" />
          </div>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div>
            <label class="block font-semibold text-text-primary mb-1" for="new-airline-flight">Flight number</label>
            <input id="new-airline-flight" type="text" class="aero-input w-full rounded-xl px-3 py-2 text-xs font-telemetry-mono uppercase" placeholder="Made for you if empty" />
          </div>
          <div>
            <label class="block font-semibold text-text-primary mb-1" for="new-airline-fare">Base fare (€)</label>
            <input id="new-airline-fare" type="number" min="49" max="9999" value="165" class="aero-input w-full rounded-xl px-3 py-2 text-xs font-telemetry-mono" />
          </div>
          <div>
            <label class="block font-semibold text-text-primary mb-1" for="new-airline-color">Label colour</label>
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
          <label class="block font-semibold text-text-primary mb-1" for="new-airline-preset">Photo</label>
          <select id="new-airline-preset" class="aero-input w-full rounded-xl px-3 py-2 text-xs mb-2">
            <option value="images/airlines/emirates-a380.jpg">Airbus A380 Widebody</option>
            <option value="images/airlines/qatar-a350.jpg">Airbus A350 Long-Haul</option>
            <option value="images/airlines/pia-777.jpg">Boeing 777-200ER</option>
            <option value="images/airlines/klm-jet.jpg">Boeing 737 Narrowbody</option>
            <option value="images/airlines/ba-747.jpg">Boeing 747 Queen</option>
            <option value="images/airlines/lufthansa-jet.jpg">Airbus A321 Euro Jet</option>
          </select>
          <input id="new-airline-img-url" type="url" class="aero-input w-full rounded-xl px-3 py-2 text-xs mb-2" placeholder="Or paste an image link (https://...)" />
          <label class="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-surface-container-lowest border border-dashed border-border-subtle cursor-pointer hover:border-primary/60">
            <span id="new-airline-file-label" class="text-[11px] text-text-secondary truncate">Or use a picture from this computer</span>
            <span class="px-2.5 py-0.5 rounded-lg bg-primary/10 text-primary font-semibold text-[10px] shrink-0">Choose</span>
            <input id="new-airline-file" type="file" accept="image/*" class="hidden" />
          </label>
        </div>
        <div id="add-airline-error" class="hidden p-2.5 rounded-xl bg-red-500/10 text-red-500 text-[11px]"></div>
        <button type="submit" class="w-full py-3 rounded-xl bg-[#246bfd] hover:bg-[#1d5be0] text-white font-semibold text-sm">
          Add and put on sale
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

    document.getElementById("add-airline-modal-form")?.addEventListener("submit", async (e) => {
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
          errEl.textContent = "Please fill in the name, code, aircraft and home airport.";
          errEl.classList.remove("hidden");
        }
        return;
      }

      const baseFare = Math.max(49, Math.min(9999, Math.round(Number.isFinite(baseFareRaw) ? baseFareRaw : 165)));
      await whileBusy(e.target, async () => {
        try {
          await api.post("/api/admin/airlines", {
            name, code, aircraft, detail, baseFare,
            flightNo: flightInput,
            badgeBg: colorPair[0],
            accentText: colorPair[1],
            imageSrc: uploadedDataUrl || customUrl || presetImg
          });
        } catch (error) {
          errEl.textContent = error.message;
          errEl.classList.remove("hidden");
          return;
        }
        await loadAirlines();
        await refreshStaff();
        window.aerolinkCloseModal?.();
        toast(`Added ${name} (${code}). Passengers can book it now.`);
      });
    });
  }

  const BAG_STATE = { PENDING: ["Waiting", "is-wait"], FLAGGED: ["Stopped", "is-bad"], CLEARED: ["Cleared", "is-ok"] };

  function bagRow(bag) {
    const [label, tone] = BAG_STATE[bag.securityState];
    const button = (state, text, extra = "") => `<button class="${extra}" data-sec-bag="${escapeHtml(bag.bagId)}" data-sec-status="${state}" type="button">${text}</button>`;
    const actions = {
      PENDING: button("CLEARED", "Clear", "is-main") + button("FLAGGED", "Stop", "is-danger"),
      FLAGGED: button("CLEARED", "Clear", "is-main") + button("PENDING", "Check again"),
      CLEARED: button("FLAGGED", "Stop", "is-danger")
    }[bag.securityState];
    return `
      <li>
        <div class="staff-main">
          <strong>${escapeHtml(bag.ownerName)}, bag ${escapeHtml(bag.bagId)}</strong>
          <small>${escapeHtml(bag.note)}</small>
          <small>Flight ${escapeHtml(bag.flight)}, ${escapeHtml(bag.checkpoint)}</small>
        </div>
        <span class="staff-state ${tone}">${label}</span>
        <div class="staff-buttons">${actions}</div>
      </li>`;
  }

  function incidentRow(inc) {
    const [label, tone, next] = {
      OPEN: ["New", "is-bad", "Start working on it"],
      INVESTIGATING: ["Being handled", "is-wait", "Mark as solved"],
      RESOLVED: ["Solved", "is-ok", "Open again"]
    }[inc.status];
    const serious = { HIGH: "High", MEDIUM: "Medium", LOW: "Low" }[inc.severity];
    return `
      <li class="is-stacked">
        <div class="staff-main">
          <strong>${escapeHtml(inc.checkpoint)}</strong>
          <p>${escapeHtml(inc.summary)}</p>
          <small>${serious} priority, reported ${escapeHtml(formatTimestamp(inc.createdAt))} by ${escapeHtml(inc.reportedBy)}</small>
        </div>
        <span class="staff-state ${tone}">${label}</span>
        <div class="staff-buttons"><button class="${inc.status === "RESOLVED" ? "" : "is-main"}" data-inc-toggle="${escapeHtml(inc.id)}" type="button">${next}</button></div>
      </li>`;
  }

  function renderSecurityConsole() {
    if (!currentAccount || (currentAccount.role !== "security" && currentAccount.role !== "admin")) return;

    const { stopped, waiting, problems, urgent } = openWork();
    const cleared = staffData.bags.filter((b) => b.securityState === "CLEARED");
    const solved = staffData.incidents.filter((i) => i.status === "RESOLVED");

    let now = { calm: true, title: "Nothing needs you right now", text: "All bags are cleared and all problems are solved." };
    if (urgent.length) now = { title: `Go to ${urgent[0].checkpoint}`, text: urgent[0].summary + (urgent.length > 1 ? ` There ${urgent.length === 2 ? "is 1 more" : `are ${urgent.length - 1} more`} high priority below.` : "") };
    else if (stopped.length) now = { title: `${plural(stopped.length, "stopped bag")} to open and check`, text: "Clear it when it is safe. A stopped bag does not go on the plane." };
    else if (waiting.length) now = { title: `${plural(waiting.length, "bag")} waiting for a decision`, text: "Clear or stop each one below." };
    else if (problems.length) now = { title: plural(problems.length, "open problem"), text: "See the list below." };
    setHtml("security-now", nowCard(now));

    setHtml("security-bags-todo", [...stopped, ...waiting].map(bagRow).join("") || emptyRow("No bags are waiting."));
    setLabel("security-bags-done-title", `Cleared bags (${cleared.length})`);
    setHtml("security-bags-done", cleared.map(bagRow).join("") || emptyRow("None yet."));

    const rank = { HIGH: 0, MEDIUM: 1, LOW: 2 };
    setHtml("security-incidents-list", [...problems].sort((a, b) => rank[a.severity] - rank[b.severity]).map(incidentRow).join("") || emptyRow("No open problems."));
    setLabel("security-solved-title", `Solved problems (${solved.length})`);
    setHtml("security-solved-list", solved.map(incidentRow).join("") || emptyRow("None yet."));
  }

  function enterPortal(state) {
    applyState(state);
    const account = currentAccount;
    setSignedInHint(true);
    document.documentElement.classList.add("aerolink-has-session");
    document.documentElement.classList.remove("aerolink-auth-route");
    setDisplayClass(publicSite, false);
    setDisplayClass(authGate, false, "is-open");
    if (/^#/.test(window.location.hash)) history.replaceState(null, "", window.location.pathname + window.location.search);
    if (appShell) appShell.classList.remove("hidden");

    buildNavigationForRole(account.role);

    const cfg = getActiveRoleConfig(account.role);
    window.dispatchEvent(new CustomEvent("aerolink-auth-login", { detail: { account, defaultView: cfg.defaultView } }));
    switchView(cfg.defaultView, true);
    resumeIntent();
  }

  // ================= PUBLIC WEBSITE <-> LOGIN ROUTES =================
  // "#login" and "#signup" open the account screen; every other address shows the website.
  const INTENT_KEY = "aerolink_intent";

  function readIntent() {
    try {
      return JSON.parse(sessionStorage.getItem(INTENT_KEY) || "null");
    } catch (_) {
      return null;
    }
  }

  function describeIntent(intent) {
    if (!intent) return "";
    if (intent.search) return `Log in or sign up to continue your ${intent.search.from} to ${intent.search.to} booking.`;
    if (intent.view === "book") return "Log in or sign up to book a flight.";
    return "Log in to open your trips, boarding pass and bags.";
  }

  function resumeIntent() {
    const intent = readIntent();
    if (!intent || !currentAccount || typeof window.aerolinkApplyIntent !== "function") return;
    sessionStorage.removeItem(INTENT_KEY);
    if (currentAccount.role === "user") window.aerolinkApplyIntent(intent);
  }

  function routeGuest() {
    if (currentAccount || !publicSite) return;
    const hash = window.location.hash;
    const mode = hash === "#login" ? "login" : hash === "#signup" ? "register" : "";
    document.documentElement.classList.remove("aerolink-auth-route");
    setDisplayClass(publicSite, !mode);
    setDisplayClass(authGate, Boolean(mode), "is-open");
    if (mode) {
      const text = describeIntent(readIntent());
      document.querySelectorAll("[data-auth-intent-note]").forEach((el) => {
        el.textContent = text;
        el.classList.toggle("hidden", !text);
      });
      switchAuthMode(mode);
      window.scrollTo({ top: 0, behavior: "auto" });
      (mode === "login" ? loginIdentifierInput : document.getElementById("reg-fullname"))?.focus({ preventScroll: true });
    } else {
      sessionStorage.removeItem(INTENT_KEY);
      const target = hash.length > 1 ? document.getElementById(hash.slice(1)) : null;
      if (target) target.scrollIntoView();
      else window.scrollTo({ top: 0, behavior: "auto" });
    }
  }

  function openAuth(mode) {
    const next = mode === "signup" ? "#signup" : "#login";
    if (window.location.hash === next) routeGuest();
    else window.location.hash = next;
  }

  function goToWebsite() {
    if (window.location.hash) history.pushState(null, "", window.location.pathname + window.location.search);
    routeGuest();
  }

  window.aerolinkRequireAuth = (intent, mode = "login") => {
    if (intent) sessionStorage.setItem(INTENT_KEY, JSON.stringify(intent));
    else sessionStorage.removeItem(INTENT_KEY);
    if (currentAccount) resumeIntent();
    else openAuth(mode);
  };

  window.addEventListener("hashchange", routeGuest);
  window.addEventListener("popstate", routeGuest);

  document.addEventListener("click", (e) => {
    const authBtn = e.target.closest("[data-auth]");
    if (authBtn) {
      const view = authBtn.getAttribute("data-intent-view");
      // Switching between the two forms keeps the action the visitor was in the middle of.
      if (!view && /^#(login|signup)$/.test(window.location.hash)) {
        openAuth(authBtn.getAttribute("data-auth"));
        return;
      }
      window.aerolinkRequireAuth(view ? { view } : null, authBtn.getAttribute("data-auth"));
      return;
    }
    if (e.target.closest("[data-site-home]")) goToWebsite();
  });

  // Loads the page again, so nothing about the last person stays on screen or in memory.
  function leavePortal(hash = "", notice = "") {
    currentAccount = null;
    setSignedInHint(false);
    if (notice) sessionStorage.setItem(NOTICE_KEY, notice);
    if (IS_ADMIN_PAGE || IS_SECURITY_PAGE) {
      window.location.replace(`index.html${hash}`);
      return;
    }
    history.replaceState(null, "", window.location.pathname + hash);
    window.location.reload();
  }

  async function signOut() {
    try {
      await api.post("/api/logout");
    } catch (error) {
      // Saying "signed out" while the session still works would be unsafe on a shared computer.
      toast(`You are still signed in. ${error.message}`);
      return;
    }
    leavePortal();
  }

  // The server refused the session: it expired, or was ended from another device.
  window.addEventListener("aerolink-session-ended", () => {
    if (currentAccount) leavePortal("#login", "Your session has ended. Please log in again.");
  });

  // Signed out in another tab, or came back with the browser's Back button: check again.
  window.addEventListener("storage", (e) => {
    if (e.key === SIGNED_IN_HINT && !e.newValue && currentAccount) leavePortal();
  });
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) window.location.reload();
  });

  // Login Form Submit (all roles)
  if (loginForm) {
    loginForm.addEventListener("submit", (e) => {
      e.preventDefault();
      clearLoginError();
      const identifier = loginIdentifierInput.value.trim();
      const password = loginPasswordInput.value;
      if (!identifier || !password) {
        showLoginError("Enter your email and password.");
        return;
      }
      whileBusy(loginForm, async () => {
        try {
          const { account } = await api.post("/api/login", { identifier, password, remember: Boolean(loginRememberInput?.checked) });
          loginForm.reset();
          await openPortalFor(account.role);
        } catch (error) {
          showLoginError(error.message);
        }
      });
    });
  }

  async function openPortalFor(role) {
    if (role === "user") {
      enterPortal(await api.get("/api/session"));
      return;
    }
    sessionStorage.removeItem(INTENT_KEY);
    setSignedInHint(true);
    window.location.href = PAGE_BY_ROLE[role];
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
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
        showRegisterError("Please enter a valid email address.");
        return;
      }
      if (password.length < 8 || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) {
        showRegisterError("Password must have 8+ characters, 1 uppercase letter, and 1 number.");
        return;
      }
      if (!termsChecked) {
        showRegisterError("Please confirm that you understand this is a demo.");
        return;
      }

      whileBusy(registerForm, async () => {
        try {
          await api.post("/api/signup", { fullName, email, password });
          registerForm.reset();
          updatePasswordStrengthMeter("");
          await openPortalFor("user");
          toast(`Welcome aboard, ${fullName}! +1,200 welcome points added.`);
        } catch (error) {
          showRegisterError(error.message);
        }
      });
    });
  }

  // Auth navigation toggles & eye icons
  // Keep any saved action when moving between the two forms.
  document.getElementById("auth-tab-register")?.addEventListener("click", () => openAuth("signup"));
  document.getElementById("auth-tab-login")?.addEventListener("click", () => openAuth("login"));
  document.getElementById("auth-back-to-login")?.addEventListener("click", () => openAuth("login"));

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

  document.getElementById("forgot-password-btn")?.addEventListener("click", () => {
    window.aerolinkOpenModal?.(
      "Forgot your password?",
      `<p class="text-sm text-text-secondary leading-relaxed">AeroLink cannot send reset emails yet. Ask an AeroLink administrator to set a new password for your account, then log in with it here.</p>`
    );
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
    else goToWebsite();
  });
  document.getElementById("header-profile-btn")?.addEventListener("click", () => {
    if (currentAccount) switchView("me", true);
  });

  signOutBtn?.addEventListener("click", signOut);
  document.getElementById("me-signout-btn")?.addEventListener("click", signOut);

  // Admin sections, filters and the "Add a person" form
  document.querySelectorAll("[data-admin-tab]").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll("[data-admin-tab]").forEach((t) => {
        t.setAttribute("aria-selected", String(t === tab));
        document.getElementById(t.getAttribute("aria-controls"))?.classList.toggle("hidden", t !== tab);
      });
    });
  });
  document.getElementById("admin-people-search")?.addEventListener("input", renderAdminDashboard);
  document.getElementById("admin-people-role")?.addEventListener("change", renderAdminDashboard);

  function showAddPerson(open) {
    document.getElementById("admin-create-account-form")?.classList.toggle("hidden", !open);
    const btn = document.getElementById("admin-add-person-btn");
    btn?.classList.toggle("hidden", open);
    btn?.setAttribute("aria-expanded", String(open));
    if (open) document.getElementById("admin-new-name")?.focus();
  }
  document.getElementById("admin-add-person-btn")?.addEventListener("click", () => showAddPerson(true));
  document.getElementById("admin-add-person-cancel")?.addEventListener("click", () => showAddPerson(false));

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

    whileBusy(e.target, async () => {
      try {
        const { id } = await api.post("/api/admin/accounts", { role, id: customId, username, fullName, password, flight });
        e.target.reset();
        feedback.textContent = "";
        showAddPerson(false);
        toast(`${fullName} can log in now (${id}).`);
      } catch (error) {
        feedback.textContent = error.message;
      }
      await refreshStaff();
    });
  });

  function openResetPasswordModal(target) {
    window.aerolinkOpenModal?.(
      "Set a new password",
      `<form id="reset-password-form" class="space-y-3 text-xs">
        <label class="block font-semibold text-text-primary" for="reset-password-input">New password for ${escapeHtml(target.fullName)}</label>
        <input id="reset-password-input" type="text" autocomplete="off" class="aero-input w-full rounded-xl px-3.5 py-2.5 text-sm" placeholder="8+ characters, 1 uppercase, 1 number" />
        <p id="reset-password-error" class="text-red-500" role="alert"></p>
        <button type="submit" class="w-full py-3 rounded-xl bg-[#246bfd] text-white font-semibold text-sm">Save password</button>
      </form>`
    );
    document.getElementById("reset-password-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const password = document.getElementById("reset-password-input").value;
      whileBusy(e.target, async () => {
        try {
          await api.post(`/api/admin/accounts/${encodeURIComponent(target.id)}/password`, { password });
        } catch (error) {
          document.getElementById("reset-password-error").textContent = error.message;
          return;
        }
        window.aerolinkCloseModal?.();
        toast(`Password updated for ${target.fullName}`);
        await refreshStaff();
      });
    });
  }

  document.getElementById("admin-people-list")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-admin-action]");
    if (!btn || !currentAccount || currentAccount.role !== "admin") return;
    const action = btn.getAttribute("data-admin-action");
    const targetId = btn.getAttribute("data-account-id");
    const target = staffData.accounts.find((a) => a.id === targetId);
    if (!target || target.id === currentAccount.id) return;
    const path = `/api/admin/accounts/${encodeURIComponent(targetId)}`;

    if (action === "reset-password") openResetPasswordModal(target);
    else if (action === "toggle-status") {
      const change = () => api.post(`${path}/status`);
      if (target.status === "ACTIVE") confirmAction(`Block ${target.fullName}?`, "They are logged out now and cannot log in until you unblock them. Nothing is deleted.", "Block", change, `Blocked ${target.fullName}`);
      else staffAction(change).then((ok) => ok && toast(`${target.fullName} can log in again`));
    } else if (action === "delete") confirmDelete(target.fullName, "Their trips and bags are deleted too.", () => api.del(path));
  });

  function confirmAction(title, note, label, work, doneText) {
    window.aerolinkOpenModal?.(
      title,
      `<p class="text-sm text-text-secondary mb-4">${escapeHtml(note)}</p>
       <button id="confirm-action-btn" type="button" class="w-full py-3 rounded-xl bg-red-600 text-white font-semibold text-sm">${escapeHtml(label)}</button>`
    );
    document.getElementById("confirm-action-btn")?.addEventListener("click", async () => {
      window.aerolinkCloseModal?.();
      if (await staffAction(work)) toast(doneText);
    });
  }

  const confirmDelete = (name, note, work) => confirmAction(`Delete ${name}?`, `${note} This cannot be undone.`, "Delete", work, `Deleted ${name}`);

  document.getElementById("admin-audit-filter")?.addEventListener("change", () => {
    auditShown = AUDIT_PAGE;
    renderAdminDashboard();
  });
  document.getElementById("admin-audit-more")?.addEventListener("click", () => {
    auditShown += AUDIT_PAGE;
    renderAdminDashboard();
  });
  document.getElementById("admin-add-airline-btn")?.addEventListener("click", openAddAirlineModal);

  document.getElementById("admin-airlines-list")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-airline-action]");
    if (!btn || !currentAccount || currentAccount.role !== "admin") return;
    const action = btn.getAttribute("data-airline-action");
    const targetId = btn.getAttribute("data-airline-id");
    const target = airlines.find((a) => a.id === targetId);
    if (!target) return;
    const path = `/api/admin/airlines/${encodeURIComponent(targetId)}`;
    const change = async (work) => {
      const done = await work();
      await loadAirlines();
      return done;
    };
    if (action === "toggle") staffAction(() => change(() => api.post(`${path}/status`)));
    else if (action === "delete") confirmDelete(target.name, "Its flights leave the search. Booked trips stay.", () => change(() => api.del(path)));
  });

  // Security Actions
  document.querySelectorAll("[data-bag-list]").forEach((list) =>
    list.addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-sec-bag]");
      if (!btn || !currentAccount) return;
      const bagId = btn.getAttribute("data-sec-bag");
      const state = btn.getAttribute("data-sec-status");
      if (await staffAction(() => api.post(`/api/staff/bags/${encodeURIComponent(bagId)}`, { state }))) {
        toast(`Bag ${bagId}: ${{ CLEARED: "cleared to fly", FLAGGED: "stopped", PENDING: "waiting for a new check" }[state]}`);
      }
    })
  );

  document.getElementById("security-verify-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const rawQuery = (document.getElementById("security-verify-input")?.value || "").trim();
    const resEl = document.getElementById("security-verify-result");
    if (!rawQuery || !resEl) return;

    const found = await attempt(() => api.post("/api/staff/verify", { query: rawQuery }));
    if (!found) return;
    const { person, bag } = found;
    if (!person && !bag) {
      resEl.innerHTML = `<p class="staff-result">Nothing found for "${escapeHtml(rawQuery)}". Check the spelling, or type the tag number on the bag.</p>`;
      return;
    }
    const rows = [
      person && ["Passenger", person.fullName],
      person && ["Passenger ID", person.id],
      person && ["Flight", person.assignedFlight],
      bag && !person && ["Bag belongs to", bag.ownerName],
      ["Bag", bag ? `${bag.bagId}, ${BAG_STATE[bag.securityState][0].toLowerCase()}` : "No checked bag"],
      bag && ["Collected at", bag.belt]
    ].filter(Boolean);
    resEl.innerHTML = `<dl class="app-card staff-result ticket-rows">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${escapeHtml(v)}</dd></div>`).join("")}</dl>`;
  });

  document.getElementById("security-incident-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!currentAccount || (currentAccount.role !== "security" && currentAccount.role !== "admin")) return;
    const checkpoint = (document.getElementById("sec-inc-checkpoint")?.value || "").trim();
    const severity = document.getElementById("sec-inc-severity")?.value || "MEDIUM";
    const summary = (document.getElementById("sec-inc-summary")?.value || "").trim();
    if (!checkpoint || !summary) return;
    whileBusy(e.target, async () => {
      if (await staffAction(() => api.post("/api/staff/incidents", { checkpoint, severity, summary }))) {
        e.target.reset();
        toast("Report sent. It is in the problems list.");
      }
    });
  });

  ["security-incidents-list", "security-solved-list"].forEach((id) =>
    document.getElementById(id)?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-inc-toggle]");
      if (!btn || !currentAccount) return;
      staffAction(() => api.post(`/api/staff/incidents/${btn.getAttribute("data-inc-toggle")}/next`));
    })
  );

  // Expose APIs for aerolink-app.js
  window.aerolinkSwitchView = switchView;
  window.aerolinkGetCurrentAccount = () => currentAccount;
  window.aerolinkGetTraveller = () => travellerState;
  /** Sends a change for the signed-in traveller. True when the server saved it. */
  window.aerolinkSave = async (path, body) => {
    const state = await attempt(() => api.post(path, body));
    if (!state || !currentAccount) return false;
    applyState(state);
    return true;
  };
  // Passengers only ever receive their own bags; staff see the whole queue.
  window.aerolinkGetBags = () => {
    if (!currentAccount) return [];
    return currentAccount.role === "user" ? travellerState.bags : staffData.bags;
  };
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

  // Boot: ask the server who is signed in.
  async function boot() {
    let session = null;
    let problem = "";
    try {
      session = await api.get("/api/session");
    } catch (error) {
      problem = error.message;
    }
    const account = session?.account || null;
    if (account && isRoleAllowedOnPage(account.role)) {
      enterPortal(session);
    } else if (IS_ADMIN_PAGE || IS_SECURITY_PAGE) {
      window.location.replace("index.html#login");
    } else {
      if (!problem) setSignedInHint(Boolean(account));
      staffVisitor = account;
      document.documentElement.classList.remove("aerolink-has-session");
      renderHeaderIdentity(null);
      routeGuest();
      if (problem) toast(problem);
      const notice = sessionStorage.getItem(NOTICE_KEY);
      sessionStorage.removeItem(NOTICE_KEY);
      if (notice) showLoginError(notice);
    }
  }

  boot();
  loadAirlines().catch(() => {});
})();
