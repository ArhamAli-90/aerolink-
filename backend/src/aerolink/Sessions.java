package aerolink;

import aerolink.Database.Tx;
import java.sql.SQLException;
import java.util.List;
import java.util.Map;

/**
 * Login sessions. The browser holds a random token in an HttpOnly cookie, which page scripts
 * cannot read. The database holds only the token's SHA-256, so a leaked copy cannot be used to log in.
 */
final class Sessions {
    private static final long MINUTE = 60_000L;
    private static final long DAY = 24 * 60 * MINUTE;

    private final Database db;
    private final boolean secure;
    private final String cookieName;

    Sessions(Database db, boolean secure) {
        this.db = db;
        this.secure = secure;
        this.cookieName = secure ? "__Host-aerolink_session" : "aerolink_session";
    }

    /** Starts a session, replaces the one this browser had, and returns the Set-Cookie value. */
    String start(Tx tx, Request req, String accountId, String role, boolean remember) throws SQLException {
        String old = token(req);
        if (old != null) tx.update("DELETE FROM sessions WHERE token_hash = ?", Passwords.sha256(old));
        long now = System.currentTimeMillis();
        tx.update("DELETE FROM sessions WHERE expires_at < ? OR last_seen + idle_ms < ?", now, now);
        boolean staff = !role.equals("user");
        boolean keep = remember && !staff;
        long lifetime = staff ? DAY / 3 : keep ? 30 * DAY : DAY / 2;
        long idle = staff ? 30 * MINUTE : lifetime;
        String token = Passwords.newToken();
        tx.update("INSERT INTO sessions (token_hash, account_id, created_at, last_seen, idle_ms, expires_at) VALUES (?, ?, ?, ?, ?, ?)",
                Passwords.sha256(token), accountId, now, now, idle, now + lifetime);
        return cookie(token, keep ? lifetime / 1000 : -1);
    }

    /** The active account behind the request's cookie, or null. */
    Map<String, Object> account(Request req) {
        String token = token(req);
        if (token == null) return null;
        String hash = Passwords.sha256(token);
        long now = System.currentTimeMillis();
        return db.tx(tx -> {
            Map<String, Object> row = tx.first("""
                    SELECT a.*, s.last_seen FROM sessions s JOIN accounts a ON a.id = s.account_id
                    WHERE s.token_hash = ? AND s.expires_at > ? AND s.last_seen + s.idle_ms > ? AND a.status = 'ACTIVE'""", hash, now, now);
            if (row != null && now - (Long) row.remove("lastSeen") > MINUTE) {
                tx.update("UPDATE sessions SET last_seen = ? WHERE token_hash = ?", now, hash);
            }
            return row;
        });
    }

    String end(Tx tx, Request req) throws SQLException {
        String token = token(req);
        if (token != null) tx.update("DELETE FROM sessions WHERE token_hash = ?", Passwords.sha256(token));
        return cookie("", 0);
    }

    private String cookie(String value, long maxAge) {
        return cookieName + "=" + value + "; Path=/; HttpOnly; SameSite=Strict" + (secure ? "; Secure" : "") + (maxAge >= 0 ? "; Max-Age=" + maxAge : "");
    }

    private String token(Request req) {
        List<String> headers = req.exchange.getRequestHeaders().get("Cookie");
        if (headers == null) return null;
        for (String header : headers) {
            for (String part : header.split(";")) {
                String[] pair = part.trim().split("=", 2);
                if (pair.length == 2 && pair[0].equals(cookieName) && pair[1].matches("[A-Za-z0-9_-]{43}")) return pair[1];
            }
        }
        return null;
    }
}
