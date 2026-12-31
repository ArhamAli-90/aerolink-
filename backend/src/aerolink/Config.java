package aerolink;

import java.net.URI;
import java.nio.file.Path;

/**
 * Settings, read from environment variables.
 *
 * <p>Without AEROLINK_ORIGIN the server runs in local mode: only this computer can reach it and
 * demo data is created. With AEROLINK_ORIGIN=https://your-domain it runs in public mode: cookies
 * require HTTPS, no demo accounts exist, and an own admin password is mandatory.
 */
record Config(int port, Path webRoot, String dbUrl, String origin, boolean publicMode, boolean trustProxy, String clientIpHeader, String adminPassword) {

    static final String LOCAL_ADMIN_PASSWORD = "admin123";

    static Config fromEnvironment() {
        int port = Integer.parseInt(env("PORT", "8080"));
        Path webRoot = Path.of(env("AEROLINK_WEB_ROOT", ".")).toAbsolutePath().normalize();
        String dbFile = Path.of(env("AEROLINK_DB", "backend/data/aerolink")).toAbsolutePath().normalize().toString();
        String origin = env("AEROLINK_ORIGIN", "").replaceAll("/+$", "");
        boolean publicMode = !origin.isEmpty();
        if (publicMode && !"https".equals(URI.create(origin).getScheme())) {
            throw new IllegalStateException("AEROLINK_ORIGIN must start with https://");
        }
        String adminPassword = env("AEROLINK_ADMIN_PASSWORD", publicMode ? "" : LOCAL_ADMIN_PASSWORD);
        if (publicMode && (Passwords.problem(adminPassword) != null || adminPassword.length() < 12)) {
            throw new IllegalStateException("Set AEROLINK_ADMIN_PASSWORD: 12+ characters with an uppercase letter and a number.");
        }
        return new Config(port, webRoot, "jdbc:h2:file:" + dbFile.replace('\\', '/'), origin, publicMode,
                Boolean.parseBoolean(env("AEROLINK_TRUST_PROXY", "false")), env("AEROLINK_CLIENT_IP_HEADER", ""), adminPassword);
    }

    private static String env(String name, String fallback) {
        String value = System.getenv(name);
        return value == null || value.isBlank() ? fallback : value.trim();
    }
}
