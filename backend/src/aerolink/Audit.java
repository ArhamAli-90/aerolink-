package aerolink;

import aerolink.Database.Tx;
import java.sql.SQLException;

/** Append-only record of logins and staff actions. No API call can change or remove entries. */
final class Audit {
    private Audit() {}

    static void add(Tx tx, Request req, String actorId, String role, String action, String detail) throws SQLException {
        tx.update("INSERT INTO audit_log (created_at, actor_id, role, action, detail, ip) VALUES (?, ?, ?, ?, ?, ?)",
                System.currentTimeMillis(), actorId, role, action, detail.length() > 300 ? detail.substring(0, 300) : detail, req.ip);
    }

    static void add(Tx tx, Request req, String action, String detail) throws SQLException {
        add(tx, req, req.accountId(), req.role(), action, detail);
    }
}
