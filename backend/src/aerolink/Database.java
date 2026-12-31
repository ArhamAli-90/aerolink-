package aerolink;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.h2.jdbcx.JdbcConnectionPool;

/** SQL access. Values always travel as parameters, never inside the SQL text. */
final class Database {
    interface Work<T> {
        T run(Tx tx) throws SQLException;
    }

    private final JdbcConnectionPool pool;

    Database(String url) {
        pool = JdbcConnectionPool.create(url, "aerolink", "");
        pool.setMaxConnections(20);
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
        try (Connection connection = pool.getConnection()) {
            connection.setAutoCommit(false);
            try {
                T result = work.run(new Tx(connection));
                connection.commit();
                return result;
            } catch (SQLException | RuntimeException e) {
                connection.rollback();
                throw e;
            }
        } catch (SQLException e) {
            throw new IllegalStateException(e);
        }
    }

    void close() {
        pool.dispose();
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
