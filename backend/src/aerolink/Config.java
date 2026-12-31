package aerolink;

import java.net.URI;
import java.net.URISyntaxException;
import java.nio.file.Path;

/**
 * Settings, read from environment variables.
 *
 * <p>Without AEROLINK_ORIGIN the server runs in local mode: only this computer can reach it and
 * demo data is created. With AEROLINK_ORIGIN=https://your-domain it runs in public mode: cookies
 * require HTTPS, no demo accounts exist, and an own admin password is mandatory.
 *
 * <p>Data is kept in an H2 file, or in PostgreSQL when AEROLINK_DATABASE_URL is set.
 */
record Config(int port, Path webRoot, String dbUrl, String dbUser, String dbPassword, String origin, boolean publicMode, boolean trustProxy, String clientIpHeader, String adminPassword) {

    static final String LOCAL_ADMIN_PASSWORD = "admin123";
    static final String H2_FILE = "jdbc:h2:file:";

    static Config fromEnvironment() {
        int port = Integer.parseInt(env("PORT", "8080"));
        Path webRoot = Path.of(env("AEROLINK_WEB_ROOT", ".")).toAbsolutePath().normalize();
        String dbFile = Path.of(env("AEROLINK_DB", "backend/data/aerolink")).toAbsolutePath().normalize().toString();
        // Render.com gives every site its address in RENDER_EXTERNAL_URL.
        String origin = env("AEROLINK_ORIGIN", env("RENDER_EXTERNAL_URL", "")).replaceAll("/+$", "");
        boolean publicMode = !origin.isEmpty();
        if (publicMode && !"https".equals(URI.create(origin).getScheme())) {
            throw new IllegalStateException("AEROLINK_ORIGIN must start with https://");
        }
        String adminPassword = env("AEROLINK_ADMIN_PASSWORD", publicMode ? "" : LOCAL_ADMIN_PASSWORD);
        if (publicMode && (Passwords.problem(adminPassword) != null || adminPassword.length() < 12)) {
            throw new IllegalStateException("Set AEROLINK_ADMIN_PASSWORD: 12+ characters with an uppercase letter and a number.");
        }
        String[] db = {H2_FILE + dbFile.replace('\\', '/'), "aerolink", ""};
        String databaseUrl = env("AEROLINK_DATABASE_URL", "");
        if (!databaseUrl.isEmpty()) {
            db = postgres(databaseUrl);
        } else if (!env("RENDER", "").isEmpty()) {
            throw new IllegalStateException("Set AEROLINK_DATABASE_URL: files on Render are lost at every restart.");
        }
        return new Config(port, webRoot, db[0], db[1], db[2], origin, publicMode,
                Boolean.parseBoolean(env("AEROLINK_TRUST_PROXY", "false")), env("AEROLINK_CLIENT_IP_HEADER", ""), adminPassword);
    }

    /** Turns postgresql://user:password@host/name into a JDBC address, user and password. */
    static String[] postgres(String address) {
        URI uri;
        try {
            uri = new URI(address);
        } catch (URISyntaxException e) {
            uri = URI.create("");
        }
        String login = uri.getUserInfo();
        if (uri.getScheme() == null || !uri.getScheme().matches("postgres(ql)?") || uri.getHost() == null || login == null || !login.contains(":")
                || uri.getPath() == null || uri.getPath().length() < 2) {
            // The address holds a password, so it is not repeated here.
            throw new IllegalStateException("AEROLINK_DATABASE_URL must look like postgresql://user:password@host/database");
        }
        boolean local = uri.getHost().matches("localhost|127\\.0\\.0\\.1");
        // Elsewhere the connection is encrypted and the server's certificate is checked. prepareThreshold=0 suits pooled addresses.
        String url = "jdbc:postgresql://" + uri.getHost() + (uri.getPort() < 0 ? "" : ":" + uri.getPort()) + uri.getRawPath()
                + "?connectTimeout=20&socketTimeout=30&tcpKeepAlive=true&prepareThreshold=0"
                + (local ? "&sslmode=disable" : "&sslmode=verify-full&sslfactory=org.postgresql.ssl.DefaultJavaSSLFactory");
        int colon = login.indexOf(':');
        return new String[] {url, login.substring(0, colon), login.substring(colon + 1)};
    }

    private static String env(String name, String fallback) {
        String value = System.getenv(name);
        return value == null || value.isBlank() ? fallback : value.trim();
    }
}
