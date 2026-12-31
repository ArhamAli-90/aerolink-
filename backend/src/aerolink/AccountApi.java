package aerolink;

import aerolink.Database.Tx;
import java.sql.SQLException;
import java.time.Year;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

/** Login, signup, logout and changing your own password. */
final class AccountApi {
    static final Pattern EMAIL = Pattern.compile("[^\\s@<>\"']+@[^\\s@<>\"']+\\.[^\\s@<>\"']{2,}");
    private static final long QUARTER_HOUR = 15 * 60_000L;
    private static final int WELCOME_POINTS = 1200;

    private final Database db;
    private final Sessions sessions;
    private final RateLimiter limits;

    AccountApi(Database db, Sessions sessions, RateLimiter limits) {
        this.db = db;
        this.sessions = sessions;
        this.limits = limits;
    }

    /** What the browser may know about an account. Never includes the password hash. */
    static Map<String, Object> view(Map<String, Object> row) {
        Map<String, Object> out = new LinkedHashMap<>();
        for (String key : new String[] {"id", "username", "email", "fullName", "role", "tier", "points", "memberNo", "memberSince", "status", "assignedFlight", "isCore"}) {
            out.put(key, row.get(key));
        }
        return out;
    }

    Object login(Request req) {
        String identifier = req.text("identifier", "Email", 254).toLowerCase(Locale.ROOT);
        String password = req.password("password");
        boolean remember = req.flag("remember");
        // Three limits: one person guessing, one address trying many accounts, many addresses trying one account.
        String person = "login:" + req.ip + ":" + identifier;
        String address = "login-ip:" + req.ip;
        String target = "login-id:" + identifier;
        // Counted before the slow password check, so parallel guesses cannot slip past.
        limits.take(person, 5, QUARTER_HOUR / 3);
        limits.take(address, 30, QUARTER_HOUR);
        limits.take(target, 50, QUARTER_HOUR);

        Map<String, Object> account = db.tx(tx -> tx.first("SELECT * FROM accounts WHERE email = ? OR username = ?", identifier, identifier));
        String stored = account == null ? null : (String) account.get("passwordHash");
        if (!Passwords.matches(password, stored)) {
            db.tx(tx -> {
                // The typed text is not logged: people sometimes type a password into the email box.
                Audit.add(tx, req, account == null ? "UNKNOWN" : (String) account.get("id"), account == null ? "guest" : (String) account.get("role"),
                        "LOGIN_FAILED", account == null ? "Unknown email" : "Wrong password");
                return null;
            });
            throw new ApiException(401, "Email or password is incorrect.");
        }
        if (!"ACTIVE".equals(account.get("status"))) throw new ApiException(403, "This account is suspended. Contact AeroLink support.");
        limits.clear(person);

        String id = (String) account.get("id");
        String role = (String) account.get("role");
        String cookie = db.tx(tx -> {
            tx.update("UPDATE accounts SET last_login = ? WHERE id = ?", System.currentTimeMillis(), id);
            Audit.add(tx, req, id, role, "LOGIN_SUCCESS", account.get("fullName") + " signed in");
            return sessions.start(tx, req, id, role, remember);
        });
        req.exchange.getResponseHeaders().add("Set-Cookie", cookie);
        return Map.of("account", view(account));
    }

    Object signup(Request req) {
        String fullName = req.text("fullName", "Full name", 80);
        String email = req.text("email", "Email", 254).toLowerCase(Locale.ROOT);
        String password = req.password("password");
        if (!EMAIL.matcher(email).matches()) throw new ApiException(400, "Please enter a valid email address.");
        String problem = Passwords.problem(password);
        if (problem != null) throw new ApiException(400, problem);
        limits.take("signup:" + req.ip, 20, 4 * QUARTER_HOUR);

        String hash = Passwords.hash(password);
        return db.tx(tx -> {
            String id = create(tx, null, email, email, hash, fullName, "user", "No trip booked");
            Audit.add(tx, req, id, "user", "USER_REGISTERED", "New member " + id);
            req.exchange.getResponseHeaders().add("Set-Cookie", sessions.start(tx, req, id, "user", true));
            return Map.of("account", view(tx.first("SELECT * FROM accounts WHERE id = ?", id)));
        });
    }

    /** Inserts an account with a free id. Throws 409 when the id, email or username is in use. */
    static String create(Tx tx, String wantedId, String username, String email, String hash, String fullName, String role, String flight) throws SQLException {
        String prefix = role.equals("admin") ? "ADM-" : role.equals("security") ? "SEC-" : "AX-";
        String id = wantedId != null ? wantedId : prefix + (100_000 + Passwords.RANDOM.nextInt(900_000));
        // An email may not match somebody's username either, because both can be used to log in.
        if (tx.first("SELECT id FROM accounts WHERE id = ? OR email IN (?, ?) OR username IN (?, ?)", id, email, username, email, username) != null) {
            throw new ApiException(409, wantedId == null ? "An account with this email already exists. Please log in." : "ID or username already exists.");
        }
        boolean passenger = role.equals("user");
        try {
            tx.update("""
                    INSERT INTO accounts (id, username, email, password_hash, full_name, role, tier, points, member_no, member_since, assigned_flight, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                    id, username, email, hash, fullName, role, passenger ? "MEMBER" : "OPS", passenger ? WELCOME_POINTS : 0,
                    id.replace('-', ' '), Year.now().toString(), flight, System.currentTimeMillis());
        } catch (SQLException e) {
            if (Database.isDuplicate(e)) throw new ApiException(409, "An account with this email already exists. Please log in.");
            throw e;
        }
        return id;
    }

    Object logout(Request req) {
        req.exchange.getResponseHeaders().add("Set-Cookie", db.tx(tx -> {
            if (req.account != null) Audit.add(tx, req, "LOGOUT", req.account.get("fullName") + " signed out");
            return sessions.end(tx, req);
        }));
        return Map.of("ok", true);
    }

    Object changePassword(Request req) {
        String current = req.password("current");
        String next = req.password("next");
        String key = "password:" + req.accountId();
        limits.take(key, 5, QUARTER_HOUR);
        if (!Passwords.matches(current, (String) req.account.get("passwordHash"))) throw new ApiException(400, "Your current password is incorrect.");
        String problem = Passwords.problem(next);
        if (problem != null) throw new ApiException(400, problem);
        limits.clear(key);
        String hash = Passwords.hash(next);
        String cookie = db.tx(tx -> {
            tx.update("UPDATE accounts SET password_hash = ? WHERE id = ?", hash, req.accountId());
            // Signs out every device, then gives this one a new session that ends with the browser.
            tx.update("DELETE FROM sessions WHERE account_id = ?", req.accountId());
            Audit.add(tx, req, "PASSWORD_CHANGED", req.accountId() + " changed their password");
            return sessions.start(tx, req, req.accountId(), req.role(), false);
        });
        req.exchange.getResponseHeaders().add("Set-Cookie", cookie);
        return Map.of("ok", true);
    }
}
