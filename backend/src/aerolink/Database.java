package aerolink;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentLinkedDeque;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;

/** SQL access. Values always travel as parameters, never inside the SQL text. */
final class Database {
    interface Work<T> {
        T run(Tx tx) throws SQLException;
    }

    private record Idle(Connection connection, long since) {}

    private static final int MAX_CONNECTIONS = 20;
    private static final long CHECK_AFTER_NANOS = 1_000_000_000L;

    private final String url;
    private final String user;
    private final String password;
    private final ConcurrentLinkedDeque<Idle> idle = new ConcurrentLinkedDeque<>();
    private final Semaphore permits = new Semaphore(MAX_CONNECTIONS);

    Database(String url, String user, String password) {
        this.url = url;
        this.user = user;
        this.password = password;
        try (InputStream in = Database.class.getResourceAsStream("/schema.sql")) {
            String schema = new String(in.readAllBytes(), StandardCharsets.UTF_8);
            tx(t -> {
                for (String statement : schema.split(";")) if (!statement.isBlank()) t.update(statement);
                return null;
            });
        } catch (IOException e) {
            throw new IllegalStateException("schema.sql is missing", e);
        }
    }

    /** Runs work in one transaction: everything is saved, or nothing. */
    <T> T tx(Work<T> work) {
        try {
            Connection connection = borrow();
            boolean reusable = false;
            try {
                T result = work.run(new Tx(connection));
                connection.commit();
                reusable = true;
                return result;
            } catch (SQLException | RuntimeException e) {
                try {
                    connection.rollback();
                    reusable = true;
                } catch (SQLException lost) {
                    e.addSuppressed(lost);
                }
                throw e;
            } finally {
                giveBack(connection, reusable);
            }
        } catch (SQLException e) {
            throw new IllegalStateException(e);
        }
    }

    /** An open connection. A hosted database closes idle ones when it sleeps, so rested connections are checked first. */
    private Connection borrow() throws SQLException {
        try {
            if (!permits.tryAcquire(30, TimeUnit.SECONDS)) throw new SQLException("All database connections are busy");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new SQLException("Interrupted while waiting for the database", e);
        }
        boolean handedOut = false;
        try {
            Connection connection = null;
            for (Idle next; connection == null && (next = idle.pollFirst()) != null; ) {
                if (System.nanoTime() - next.since() < CHECK_AFTER_NANOS || next.connection().isValid(5)) connection = next.connection();
                else closeQuietly(next.connection());
            }
            if (connection == null) {
                connection = DriverManager.getConnection(url, user, password);
                connection.setAutoCommit(false);
            }
            handedOut = true;
            return connection;
        } finally {
            if (!handedOut) permits.release();
        }
    }

    private void giveBack(Connection connection, boolean reusable) {
        if (reusable) idle.addFirst(new Idle(connection, System.nanoTime()));
        else closeQuietly(connection);
        permits.release();
    }

    private static void closeQuietly(Connection connection) {
        try {
            connection.close();
        } catch (SQLException ignored) {
            // It is being thrown away in any case.
        }
    }

    void close() {
        for (Idle next; (next = idle.pollFirst()) != null; ) closeQuietly(next.connection());
    }

    record Tx(Connection connection) {
        int update(String sql, Object... params) throws SQLException {
            try (PreparedStatement statement = prepare(sql, params)) {
                return statement.executeUpdate();
            }
        }

        /** Rows as maps with camelCase keys, ready to be sent as JSON. */
        List<Map<String, Object>> query(String sql, Object... params) throws SQLException {
            try (PreparedStatement statement = prepare(sql, params); ResultSet rs = statement.executeQuery()) {
                ResultSetMetaData meta = rs.getMetaData();
                List<Map<String, Object>> rows = new ArrayList<>();
                while (rs.next()) {
                    Map<String, Object> row = new LinkedHashMap<>();
                    for (int i = 1; i <= meta.getColumnCount(); i++) {
                        Object value = rs.getObject(i);
                        row.put(camelCase(meta.getColumnLabel(i)), value instanceof java.sql.Clob ? rs.getString(i) : value);
                    }
                    rows.add(row);
                }
                return rows;
            }
        }

        Map<String, Object> first(String sql, Object... params) throws SQLException {
            List<Map<String, Object>> rows = query(sql, params);
            return rows.isEmpty() ? null : rows.get(0);
        }

        private PreparedStatement prepare(String sql, Object... params) throws SQLException {
            PreparedStatement statement = connection.prepareStatement(sql);
            for (int i = 0; i < params.length; i++) statement.setObject(i + 1, params[i]);
            return statement;
        }
    }

    static boolean isDuplicate(SQLException e) {
        return "23505".equals(e.getSQLState());
    }

    private static String camelCase(String column) {
        StringBuilder out = new StringBuilder();
        for (String part : column.toLowerCase(Locale.ROOT).split("_")) {
            out.append(out.isEmpty() ? part : Character.toUpperCase(part.charAt(0)) + part.substring(1));
        }
        return out.toString();
    }
}
