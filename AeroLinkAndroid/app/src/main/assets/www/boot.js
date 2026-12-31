/* Runs in <head> before the first paint: theme, and which screen to show while the page loads.
   "aerolink_signed_in" is only a display hint. The real session is an HttpOnly cookie that
   scripts cannot read, and the server decides what an account may see. */
(function () {
  "use strict";
  var root = document.documentElement;
  try {
    if (localStorage.getItem("aerolink-theme") === "dark") root.classList.add("dark");
    if (localStorage.getItem("aerolink_signed_in")) root.classList.add("aerolink-has-session");
    else if (/^#(login|signup)$/.test(location.hash)) root.classList.add("aerolink-auth-route");
    // The phone app has its own look: Android app, installed web app, or ?app=1 to preview it here.
    if (/[?&]app=1/.test(location.search)) sessionStorage.setItem("aerolink_app_preview", "1");
    if (/AeroLinkApp/.test(navigator.userAgent) || matchMedia("(display-mode: standalone)").matches || sessionStorage.getItem("aerolink_app_preview")) {
      root.classList.add("aero-app", "aerolink-splash-seen");
    }
    if (sessionStorage.getItem("aerolink_splash_seen")) root.classList.add("aerolink-splash-seen");

    // Older versions kept accounts, password hashes and trips in the browser. Remove them.
    [
      "aerolink_accounts_v2", "aerolink_session_v2", "aerolink_admin_session_v2", "aerolink_security_session_v2",
      "aerolink_bags_v2", "aerolink_incidents_v2", "aerolink_audit_v2", "aerolink_airlines_v1", "aerolink_travellers_v1"
    ].forEach(function (key) {
      localStorage.removeItem(key);
      sessionStorage.removeItem(key);
    });
  } catch (_) {}
})();
