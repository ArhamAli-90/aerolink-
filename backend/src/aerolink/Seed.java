package aerolink;

import java.time.Instant;

/** First-run data. Runs only when the database has no accounts. */
final class Seed {
    private Seed() {}

    static void run(Database db, Config config) {
        db.tx(tx -> {
            if (tx.first("SELECT id FROM accounts FETCH FIRST 1 ROW ONLY") != null) return null;
            account(tx, "ADM-001", "admin", "admin@aerolink.com", config.adminPassword(), "Arham Ali", "admin", "COMMAND", 0, "2020");
            airlines(tx);
            if (config.publicMode()) return null;

            // Local demo data. Passengers have no password: set one from the admin table to log in as them.
            account(tx, "SEC-104", "security", "security@aerolink.aero", "Security@737", "Tariq Vance", "security", "OPS", 0, "2022");
            account(tx, "AX-4471", "sophia.w", "sophia.w@mail.com", null, "Sophia Williams", "user", "GOLD", 42180, "2019");
            account(tx, "USR-204", "sara.khan", "sara.khan@mail.com", null, "Sara Khan", "user", "GOLD", 29450, "2023");
            bag(tx, "0412 2481", "AX-4471", "Sophia Williams", "AX 412", "AMS ➔ LIS", "AMS Departures 3 · Desk 8", "Hold 2 · Pallet #09", "Belt 4 · LIS Arrivals", 18.4, "ON BOARD", "CLEARED", "Loaded on AX 412");
            bag(tx, "EK 784502", "USR-204", "Sara Khan", "EK 001", "DXB ➔ LHR", "X-Ray Scanner 09", "Hold 2A · Pallet #14", "Belt 08 · LHR T3", 24.5, "LOADED", "CLEARED", "Loaded on board");
            bag(tx, "EK 912440", null, "Zain Raza", "EK 201", "DXB ➔ JFK", "Zone C · Scanner 04", "Hold 1B · Pallet #06", "Belt 03 · JFK T4", 19.2, "SCREENING", "PENDING", "In queue for X-ray");
            bag(tx, "EK 440118", null, "Elena Rostova", "EK 019", "DXB ➔ MAN", "Terminal 3 · Bay 02", "Hold Area · Inspection", "Hold Bay", 28, "HOLD", "FLAGGED", "Power bank detected, manual check required");
            tx.update("INSERT INTO incidents (checkpoint, severity, status, reported_by, created_at, summary) VALUES (?, 'HIGH', 'OPEN', 'SEC-104', ?, ?)",
                    "AMS Pier D · Scanner 09", now(), "Bag EK 440118 flagged for a lithium battery pack during X-ray.");
            return null;
        });
    }

    private static long now() {
        return Instant.now().toEpochMilli();
    }

    private static void account(Database.Tx tx, String id, String username, String email, String password, String name, String role, String tier, int points, String since) throws java.sql.SQLException {
        tx.update("""
                INSERT INTO accounts (id, username, email, password_hash, full_name, role, tier, points, member_no, member_since, assigned_flight, is_core, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'No trip booked', TRUE, ?)""",
                id, username, email, password == null ? null : Passwords.hash(password), name, role, tier, points, id, since, now());
    }

    private static void bag(Database.Tx tx, String id, String owner, String name, String flight, String route, String checkpoint, String hold, String belt, double kg, String status, String state, String note) throws java.sql.SQLException {
        tx.update("""
                INSERT INTO bags (bag_id, owner_id, owner_name, flight, route, checkpoint, hold, belt, weight_kg, status, security_state, updated_by, updated_at, note)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SEC-104', ?, ?)""", id, owner, name, flight, route, checkpoint, hold, belt, kg, status, state, now(), note);
    }

    private static void airlines(Database.Tx tx) throws java.sql.SQLException {
        String[][] rows = {
            {"PK", "PIA · PK", "Pakistan International Airlines", "Boeing 777-200ER", "AP-BMH · Long-Haul", "AX 226", "212", "bg-emerald-600/90", "text-emerald-500", "pia-777.jpg"},
            {"QR", "QATAR · QR", "Qatar Airways", "Airbus A350-1000", "A7-ALU · Doha Hub", "AX 660", "129", "bg-[#6d1d3a]/90", "text-amber-500", "qatar-a350.jpg"},
            {"EK", "EMIRATES · EK", "Emirates", "Airbus A380-800", "A6-EEX · DXB Terminal 3", "AX 118", "176", "bg-red-600/90", "text-primary", "emirates-a380.jpg"},
            {"KL", "KLM · KL", "KLM Royal Dutch Airlines", "Boeing 737-800", "Schiphol AMS Hub", "AX 412", "148", "bg-sky-600/90", "text-sky-400", "klm-jet.jpg"},
            {"BA", "BRITISH · BA", "British Airways", "Boeing 747-400", "G-CIVU · LHR Hub", "AX 884", "118", "bg-blue-800/90", "text-primary", "ba-747.jpg"},
            {"LH", "LUFTHANSA · LH", "Lufthansa", "Airbus A321-200", "D-AISR · European Network", "LH 902", "164", "bg-slate-800/90", "text-amber-400", "lufthansa-jet.jpg"}
        };
        for (String[] r : rows) {
            tx.update("""
                    INSERT INTO airlines (id, code, badge_label, name, aircraft, detail, flight_no, base_fare, badge_bg, accent_text, image_src, status, is_core)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', TRUE)""",
                    "AIR-" + r[0], r[0], r[1], r[2], r[3], r[4], r[5], Integer.parseInt(r[6]), r[7], r[8], "images/airlines/" + r[9]);
        }
    }
}
