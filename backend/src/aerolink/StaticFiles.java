package aerolink;

import com.sun.net.httpserver.HttpExchange;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/** Serves only the website's own files. Anything not listed here (notes, source, database) is a 404. */
final class StaticFiles {
    private static final Set<String> FILES = Set.of("index.html", "admin.html", "security.html", "manifest.json",
            "tailwind.bundle.css", "styles.css", "public-site.css", "app-screens.css", "app-mobile.css", "world-clock.css",
            "boot.js", "api.js", "script.js", "auth-portal.js", "booking-core.js", "aerolink-app.js", "aerolink-search.js", "public-site.js", "world-clock.js");
    private static final Pattern MEDIA = Pattern.compile("(frames|images/airlines|icons)/[A-Za-z0-9_-]+\\.(jpg|png|webp|svg)");
    private static final Map<String, String> TYPES = Map.of("html", "text/html; charset=utf-8", "js", "text/javascript; charset=utf-8", "css", "text/css; charset=utf-8",
            "json", "application/json; charset=utf-8", "jpg", "image/jpeg", "png", "image/png", "webp", "image/webp", "svg", "image/svg+xml");

    private final Path root;

    StaticFiles(Path root) {
        this.root = root;
        if (!Files.isRegularFile(root.resolve("index.html"))) throw new IllegalStateException("No index.html in " + root + ". Set AEROLINK_WEB_ROOT.");
    }

    /** The file name for a URL path, or null. */
    static String resolve(String path) {
        String name = path.replaceAll("^/+|/+$", "");
        name = switch (name) {
            case "" -> "index.html";
            case "admin", "security", "index" -> name + ".html";
            default -> name;
        };
        return FILES.contains(name) || MEDIA.matcher(name).matches() ? name : null;
    }

    void send(HttpExchange exchange, String name) throws IOException {
        Path file = root.resolve(name);
        if (!Files.isRegularFile(file)) throw new ApiException(404, "Not found");
        String tag = "\"" + Long.toHexString(Files.getLastModifiedTime(file).toMillis()) + "-" + Long.toHexString(Files.size(file)) + "\"";
        var headers = exchange.getResponseHeaders();
        headers.set("Content-Type", TYPES.get(name.substring(name.lastIndexOf('.') + 1)));
        boolean staffPage = name.equals("admin.html") || name.equals("security.html");
        headers.set("Cache-Control", staffPage ? "no-store" : MEDIA.matcher(name).matches() ? "public, max-age=86400, s-maxage=86400" : "no-cache");
        if (!staffPage) headers.set("ETag", tag);
        if (!staffPage && tag.equals(exchange.getRequestHeaders().getFirst("If-None-Match"))) {
            exchange.sendResponseHeaders(304, -1);
            return;
        }
        byte[] bytes = Files.readAllBytes(file);
        boolean head = exchange.getRequestMethod().equals("HEAD");
        exchange.sendResponseHeaders(200, head ? -1 : bytes.length);
        if (!head) exchange.getResponseBody().write(bytes);
    }
}
