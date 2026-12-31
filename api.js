/**
 * Calls to the AeroLink server. The session cookie travels automatically and is never visible here.
 * Failures throw an Error whose message can be shown to the person, with the HTTP status on it.
 */
(function initApi() {
  "use strict";

  async function call(method, path, body) {
    let response;
    try {
      response = await fetch(path, {
        method,
        credentials: "same-origin",
        cache: "no-store",
        headers: method === "GET" ? {} : { "Content-Type": "application/json", "X-Requested-With": "aerolink" },
        body: method === "GET" ? undefined : JSON.stringify(body || {})
      });
    } catch (_) {
      throw Object.assign(new Error("Cannot reach AeroLink. Check your connection and try again."), { status: 0 });
    }
    const data = await response.json().catch(() => null);
    if (response.ok && data) return data;
    const error = Object.assign(new Error(data?.error || "AeroLink is not available right now. Please try again."), { status: response.status });
    if (response.status === 401 && path !== "/api/login") window.dispatchEvent(new CustomEvent("aerolink-session-ended"));
    throw error;
  }

  window.aerolinkApi = {
    get: (path) => call("GET", path),
    post: (path, body) => call("POST", path, body),
    del: (path) => call("DELETE", path)
  };

  // A picture that cannot load falls back to a stock aircraft photo.
  document.addEventListener("error", (e) => {
    const img = e.target;
    if (img instanceof HTMLImageElement && img.hasAttribute("data-plane-img")) {
      img.removeAttribute("data-plane-img");
      img.src = "images/airlines/emirates-a380.jpg";
    }
  }, true);
})();
