import com.sun.net.httpserver.Headers;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import com.sun.net.httpserver.HttpServer;

import java.io.IOException;
import java.io.OutputStream;
import java.net.BindException;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.Executors;

/**
 * Lightweight zero-dependency Java HTTP server for the AEROLINK scroll showcase.
 * Compatible with Java 8+ (Antigravity, VS Code, and Android Studio JBR/JDK).
 */
public class Main {
    private static final int DEFAULT_PORT = 8080;
    private static final Map<String, String> MIME_TYPES = new HashMap<>();

    static {
        MIME_TYPES.put(".html", "text/html; charset=utf-8");
        MIME_TYPES.put(".js", "application/javascript; charset=utf-8");
        MIME_TYPES.put(".css", "text/css; charset=utf-8");
        MIME_TYPES.put(".json", "application/json; charset=utf-8");
        MIME_TYPES.put(".jpg", "image/jpeg");
        MIME_TYPES.put(".jpeg", "image/jpeg");
        MIME_TYPES.put(".png", "image/png");
        MIME_TYPES.put(".webp", "image/webp");
        MIME_TYPES.put(".svg", "image/svg+xml");
        MIME_TYPES.put(".ico", "image/x-icon");
    }

    public static void main(String[] args) throws IOException {
        Path rootDir = resolveRootDirectory();
        HttpServer server = bindAvailablePort(DEFAULT_PORT, 20);
        server.createContext("/", new StaticFileHandler(rootDir));
        server.setExecutor(Executors.newFixedThreadPool(8));
        server.start();

        int boundPort = server.getAddress().getPort();
        System.out.println("AEROLINK Java server running at http://localhost:" + boundPort);
        System.out.println("Serving directory: " + rootDir);
    }

    private static Path resolveRootDirectory() {
        Path cwd = Paths.get("").toAbsolutePath().normalize();
        if (Files.isRegularFile(cwd.resolve("index.html"))) {
            return cwd;
        }
        Path nested = cwd.resolve("AEROLINKWEBSITE");
        if (Files.isRegularFile(nested.resolve("index.html"))) {
            return nested.normalize();
        }
        return cwd;
    }

    private static HttpServer bindAvailablePort(int startPort, int maxAttempts) throws IOException {
        for (int offset = 0; offset < maxAttempts; offset++) {
            int port = startPort + offset;
            try {
                return HttpServer.create(new InetSocketAddress("127.0.0.1", port), 0);
            } catch (BindException ignored) {
                // Try the next sequential port if already in use.
            }
        }
        throw new IOException("No available port found in range " + startPort + "-" + (startPort + maxAttempts - 1));
    }

    private static class StaticFileHandler implements HttpHandler {
        private final Path rootDir;

        StaticFileHandler(Path rootDir) {
            this.rootDir = rootDir;
        }

        @Override
        public void handle(HttpExchange exchange) throws IOException {
            String method = exchange.getRequestMethod();
            if (!"GET".equalsIgnoreCase(method) && !"HEAD".equalsIgnoreCase(method)) {
                sendText(exchange, 405, "Method Not Allowed");
                return;
            }

            Path filePath = resolveSafePath(exchange.getRequestURI());
            if (filePath == null) {
                sendText(exchange, 403, "Forbidden");
                return;
            }

            if (!Files.isRegularFile(filePath)) {
                sendText(exchange, 404, "Not Found");
                return;
            }

            String fileName = filePath.getFileName().toString().toLowerCase(Locale.ROOT);
            int dotIndex = fileName.lastIndexOf('.');
            String ext = dotIndex >= 0 ? fileName.substring(dotIndex) : "";
            String contentType = MIME_TYPES.getOrDefault(ext, "application/octet-stream");
            boolean isImage = ".jpg".equals(ext) || ".jpeg".equals(ext) || ".png".equals(ext)
                    || ".webp".equals(ext) || ".svg".equals(ext);

            byte[] content = Files.readAllBytes(filePath);
            Headers headers = exchange.getResponseHeaders();
            headers.set("Content-Type", contentType);
            headers.set("Cache-Control", isImage ? "public, max-age=86400" : "no-cache");

            if ("HEAD".equalsIgnoreCase(method)) {
                exchange.sendResponseHeaders(200, -1);
                exchange.close();
                return;
            }

            exchange.sendResponseHeaders(200, content.length);
            try (OutputStream out = exchange.getResponseBody()) {
                out.write(content);
            }
        }

        private Path resolveSafePath(URI requestUri) {
            try {
                String rawPath = requestUri.getRawPath();
                String decoded = URLDecoder.decode(rawPath == null ? "/" : rawPath, StandardCharsets.UTF_8.name());
                String normalizedRoute = decoded.replaceAll("/+$", "");
                String relative;
                if (normalizedRoute.isEmpty()) {
                    relative = "index.html";
                } else if ("/admin".equalsIgnoreCase(normalizedRoute)) {
                    relative = "admin.html";
                } else if ("/security".equalsIgnoreCase(normalizedRoute)) {
                    relative = "security.html";
                } else {
                    relative = decoded.replaceFirst("^/+", "");
                }
                Path resolved = rootDir.resolve(relative).normalize();
                if (!resolved.startsWith(rootDir)) {
                    return null;
                }
                return resolved;
            } catch (Exception ex) {
                return null;
            }
        }

        private static void sendText(HttpExchange exchange, int status, String message) throws IOException {
            byte[] bytes = message.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "text/plain; charset=utf-8");
            exchange.sendResponseHeaders(status, bytes.length);
            try (OutputStream out = exchange.getResponseBody()) {
                out.write(bytes);
            }
        }
    }
}
