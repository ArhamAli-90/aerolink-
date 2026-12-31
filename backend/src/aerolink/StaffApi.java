package aerolink;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

/** Security and administrator actions. The router has already checked the caller's role. */
final class StaffApi {
    private static final Pattern IMAGE = Pattern.compile("images/airlines/[A-Za-z0-9._-]+|https://[^\\s\"'<>]{1,500}|data:image/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+");
    private static final String[] BADGES = {"bg-[#246bfd]/90", "bg-emerald-600/90", "bg-red-600/90", "bg-amber-600/90", "bg-sky-600/90", "bg-slate-800/90"};
    private static final String[] ACCENTS = {"text-primary", "text-emerald-500", "text-red-500", "text-amber-500", "text-sky-400", "text-amber-400"};

    private final Database db;

    StaffApi(Database db) {
        this.db = db;
    }

    // ---------- Security and admin ----------

    Object operations(Request req) {
        return db.tx(tx -> {
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("bags", tx.query("SELECT * FROM bags ORDER BY updated_at DESC FETCH FIRST 500 ROWS ONLY"));
            out.put("incidents", tx.query("SELECT * FROM incidents ORDER BY id DESC FETCH FIRST 200 ROWS ONLY"));
            return out;
        });
    }

    Object setBagState(Request req, String bagId) {
        String state = req.oneOf("state", "CLEARED", "FLAGGED", "PENDING");
        return db.tx(tx -> {
            String status = state.equals("CLEARED") ? "ON BOARD" : state.equals("FLAGGED") ? "HOLD" : "SCREENING";
            String did = state.equals("CLEARED") ? "Cleared" : state.equals("FLAGGED") ? "Stopped" : "Sent back for another check";
            int changed = tx.update("UPDATE bags SET security_state = ?, status = ?, updated_by = ?, updated_at = ?, note = ? WHERE bag_id = ?",
                    state, status, req.accountId(), System.currentTimeMillis(), did + " by " + req.accountId(), bagId);
            if (changed == 0) throw new ApiException(404, "Bag not found.");
            Audit.add(tx, req, "BAG_" + state, bagId + " marked " + state);
            return Map.of("ok", true);
        });
    }

    Object addIncident(Request req) {
        String checkpoint = req.text("checkpoint", "Checkpoint", 80);
        String summary = req.text("summary", "Summary", 400);
        String severity = req.oneOf("severity", "LOW", "MEDIUM", "HIGH");
        return db.tx(tx -> {
            tx.update("INSERT INTO incidents (checkpoint, severity, status, reported_by, created_at, summary) VALUES (?, ?, 'OPEN', ?, ?, ?)",
                    checkpoint, severity, req.accountId(), System.currentTimeMillis(), summary);
            Audit.add(tx, req, "INCIDENT_OPENED", severity + " at " + checkpoint);
            return Map.of("ok", true);
        });
    }

    Object advanceIncident(Request req, String id) {
        return db.tx(tx -> {
            int changed = tx.update("""
                    UPDATE incidents SET status = CASE status WHEN 'OPEN' THEN 'INVESTIGATING' WHEN 'INVESTIGATING' THEN 'RESOLVED' ELSE 'OPEN' END
                    WHERE id = ?""", Integer.parseInt(id));
            if (changed == 0) throw new ApiException(404, "Incident not found.");
            Audit.add(tx, req, "INCIDENT_UPDATED", "INC-" + id);
            return Map.of("ok", true);
        });
    }

    /** One passenger or bag by exact id, tag, email, or part of a name. Returns only what a checkpoint needs. */
    Object verify(Request req) {
        String query = req.text("query", "Search", 80).toLowerCase(Locale.ROOT);
        return db.tx(tx -> {
            String like = "%" + query.replace("!", "!!").replace("%", "!%").replace("_", "!_") + "%";
            Map<String, Object> bag = tx.first("""
                    SELECT * FROM bags WHERE LOWER(REPLACE(bag_id, ' ', '')) = ? OR LOWER(owner_id) = ? OR LOWER(owner_name) LIKE ? ESCAPE '!'
                    ORDER BY updated_at DESC FETCH FIRST 1 ROW ONLY""", query.replace(" ", ""), query, like);
            Map<String, Object> person = tx.first("""
                    SELECT id, full_name, assigned_flight FROM accounts
                    WHERE role = 'user' AND (id = ? OR LOWER(id) = ? OR email = ? OR LOWER(full_name) LIKE ? ESCAPE '!')
                    ORDER BY id FETCH FIRST 1 ROW ONLY""", bag == null ? null : bag.get("ownerId"), query, query, like);
            Audit.add(tx, req, "VERIFY_LOOKUP", "Looked up " + (person != null ? person.get("id") : bag != null ? bag.get("bagId") : "no match"));
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("person", person);
            out.put("bag", bag);
            return out;
        });
    }

    // ---------- Admin only ----------

    Object overview(Request req) {
        return db.tx(tx -> {
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("accounts", tx.query("SELECT * FROM accounts ORDER BY is_core DESC, created_at DESC").stream().map(AccountApi::view).toList());
            out.put("audit", tx.query("SELECT * FROM audit_log ORDER BY id DESC FETCH FIRST 200 ROWS ONLY"));
            out.put("auditCount", tx.first("SELECT COUNT(*) AS n FROM audit_log").get("n"));
            return out;
        });
    }

    Object createAccount(Request req) {
        String role = req.oneOf("role", "user", "security", "admin");
        String username = req.text("username", "Email", 254).toLowerCase(Locale.ROOT);
        String fullName = req.text("fullName", "Name", 80);
        String wantedId = req.optional("id", "ID", 32).toUpperCase(Locale.ROOT);
        String flight = req.optional("flight", "Flight", 80);
        String password = req.password("password");
        String email = username.contains("@") ? username : username + "@aerolink.aero";
        if (!AccountApi.EMAIL.matcher(email).matches()) throw new ApiException(400, "Please enter a valid email address.");
        if (!wantedId.isEmpty() && !wantedId.matches("[A-Z0-9-]{3,32}")) throw new ApiException(400, "Use letters, numbers and dashes for the ID.");
        String problem = Passwords.problem(password);
        if (problem != null) throw new ApiException(400, problem);
        String hash = Passwords.hash(password);
        return db.tx(tx -> {
            String id = AccountApi.create(tx, wantedId.isEmpty() ? null : wantedId, username, email, hash, fullName, role, flight.isEmpty() ? "No trip booked" : flight);
            Audit.add(tx, req, "ACCOUNT_CREATED", "Added " + fullName + " (" + id + ")");
            return Map.of("id", id);
        });
    }

    private static Map<String, Object> otherAccount(Database.Tx tx, Request req, String id) throws java.sql.SQLException {
        if (id.equals(req.accountId())) throw new ApiException(409, "You cannot do this to your own account.");
        Map<String, Object> target = tx.first("SELECT * FROM accounts WHERE id = ? FOR UPDATE", id);
        if (target == null) throw new ApiException(404, "Account not found.");
        return target;
    }

    /** Name and id, so the activity list still makes sense after the account is gone. */
    private static String who(Map<String, Object> account) {
        return account.get("fullName") + " (" + account.get("id") + ")";
    }

    Object toggleAccount(Request req, String id) {
        return db.tx(tx -> {
            Map<String, Object> target = otherAccount(tx, req, id);
            String next = "ACTIVE".equals(target.get("status")) ? "SUSPENDED" : "ACTIVE";
            tx.update("UPDATE accounts SET status = ? WHERE id = ?", next, id);
            tx.update("DELETE FROM sessions WHERE account_id = ?", id);
            Audit.add(tx, req, "ACCOUNT_STATUS", (next.equals("ACTIVE") ? "Unblocked " : "Blocked ") + who(target));
            return Map.of("ok", true);
        });
    }

    Object resetPassword(Request req, String id) {
        String password = req.password("password");
        String problem = Passwords.problem(password);
        if (problem != null) throw new ApiException(400, problem);
        String hash = Passwords.hash(password);
        return db.tx(tx -> {
            Map<String, Object> target = otherAccount(tx, req, id);
            tx.update("UPDATE accounts SET password_hash = ? WHERE id = ?", hash, id);
            tx.update("DELETE FROM sessions WHERE account_id = ?", id);
            Audit.add(tx, req, "PASSWORD_RESET", "New password for " + who(target));
            return Map.of("ok", true);
        });
    }

    Object deleteAccount(Request req, String id) {
        return db.tx(tx -> {
            Map<String, Object> target = otherAccount(tx, req, id);
            if (Boolean.TRUE.equals(target.get("isCore"))) throw new ApiException(409, "This account cannot be deleted. Suspend it instead.");
            tx.update("DELETE FROM accounts WHERE id = ?", id);
            Audit.add(tx, req, "ACCOUNT_DELETED", "Deleted " + who(target));
            return Map.of("ok", true);
        });
    }

    /** Public: visitors need the fleet to see fares. Paused partner airlines are listed so their flights are hidden. */
    List<Map<String, Object>> airlines(Request req) {
        boolean admin = req.account != null && req.role().equals("admin");
        return db.tx(tx -> tx.query("SELECT * FROM airlines WHERE is_core OR status = 'ACTIVE' OR ? ORDER BY sort_order", admin));
    }

    Object addAirline(Request req) {
        String name = req.text("name", "Airline name", 60);
        String code = req.text("code", "IATA code", 4).toUpperCase(Locale.ROOT);
        String aircraft = req.text("aircraft", "Aircraft", 60);
        String detail = req.text("detail", "Hub or route", 80);
        String flightNo = req.optional("flightNo", "Flight number", 12).toUpperCase(Locale.ROOT);
        int fare = req.integer("baseFare", 49, 9999);
        String badge = req.oneOf("badgeBg", BADGES);
        String accent = req.oneOf("accentText", ACCENTS);
        String image = req.text("imageSrc", "Image", 600_000);
        if (!code.matches("[A-Z0-9]{2,4}")) throw new ApiException(400, "The IATA code has 2 to 4 letters or numbers.");
        if (!flightNo.matches("[A-Z0-9 ]*")) throw new ApiException(400, "Use letters and numbers for the flight number.");
        if (!IMAGE.matcher(image).matches()) throw new ApiException(400, "Use an https image link, or upload a PNG, JPG, WebP or GIF.");
        return db.tx(tx -> {
            String id = "AIR-" + code + "-" + (100_000 + Passwords.RANDOM.nextInt(900_000));
            String tag = name.split("\\s+")[0].toUpperCase(Locale.ROOT);
            String number = flightNo.isEmpty() ? code + " " + (100 + Passwords.RANDOM.nextInt(900)) : flightNo;
            if (number.matches("AX .*") || tx.first("SELECT id FROM airlines WHERE flight_no = ?", number) != null) {
                throw new ApiException(409, "Flight number " + number + " is already in use.");
            }
            tx.update("""
                    INSERT INTO airlines (id, code, badge_label, name, aircraft, detail, flight_no, base_fare, badge_bg, accent_text, image_src, status)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE')""",
                    id, code, tag.substring(0, Math.min(10, tag.length())) + " · " + code, name, aircraft, detail, number, fare, badge, accent, image);
            Audit.add(tx, req, "AIRLINE_ADDED", "Added " + name + " (" + code + ")");
            return Map.of("id", id);
        });
    }

    Object toggleAirline(Request req, String id) {
        return db.tx(tx -> {
            if (tx.update("UPDATE airlines SET status = CASE status WHEN 'ACTIVE' THEN 'PAUSED' ELSE 'ACTIVE' END WHERE id = ?", id) == 0) {
                throw new ApiException(404, "Airline not found.");
            }
            Map<String, Object> airline = tx.first("SELECT name, status FROM airlines WHERE id = ?", id);
            Audit.add(tx, req, "AIRLINE_STATUS", ("ACTIVE".equals(airline.get("status")) ? "Put on sale: " : "Paused: ") + airline.get("name"));
            return Map.of("ok", true);
        });
    }

    Object deleteAirline(Request req, String id) {
        return db.tx(tx -> {
            if (tx.update("DELETE FROM airlines WHERE id = ? AND NOT is_core", id) == 0) throw new ApiException(404, "Airline not found.");
            Audit.add(tx, req, "AIRLINE_DELETED", "Removed " + id);
            return Map.of("ok", true);
        });
    }
}
