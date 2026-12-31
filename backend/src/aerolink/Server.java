package aerolink;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Entry point: serves the website and its API from one address. */
public final class Server {
    private static final Set<String> ANYONE = Set.of();
    private static final Set<String> MEMBERS = Set.of("user", "security", "admin");
    private static final Set<String> STAFF = Set.of("security", "admin");
    private static final Set<String> ADMINS = Set.of("admin");
    private static final int SMALL = 16_384;
    private static final Map<String, String> STAFF_PAGES = Map.of("admin.html", "admin", "security.html", "security");

    private interface Handler {
        Object handle(Request req, String id) throws IOException;
    }

    private record Route(String method, Pattern path, Set<String> roles, int maxBody, Handler handler) {}

    private final Config config;
    private final Sessions sessions;
    private final StaticFiles files;
    private final Database db;
    private final RateLimiter limits = new RateLimiter();
    private final List<Route> routes = new ArrayList<>();

    private Server(Config config, Database db) {
        this.config = config;
        this.db = db;
        this.sessions = new Sessions(db, config.publicMode());
        this.files = new StaticFiles(config.webRoot());
        AccountApi accounts = new AccountApi(db, sessions, limits);
        TravellerApi traveller = new TravellerApi(db);
        StaffApi staff = new StaffApi(db);

        route("GET", "/api/session", ANYONE, (r, id) -> r.account == null ? new HashMap<>(Map.of("signedIn", false)) : traveller.state(r));
        route("GET", "/api/airlines", ANYONE, (r, id) -> staff.airlines(r));
        route("POST", "/api/login", ANYONE, (r, id) -> accounts.login(r));
        route("POST", "/api/signup", ANYONE, (r, id) -> accounts.signup(r));
        route("POST", "/api/logout", ANYONE, (r, id) -> accounts.logout(r));

        route("POST", "/api/me/password", MEMBERS, (r, id) -> accounts.changePassword(r));
        route("POST", "/api/me/preferences", MEMBERS, (r, id) -> traveller.savePreferences(r));
        route("POST", "/api/me/redeem", MEMBERS, (r, id) -> traveller.redeemPoints(r));
        route("POST", "/api/seats", MEMBERS, (r, id) -> traveller.soldSeats(r));
        route("POST", "/api/trips", MEMBERS, (r, id) -> traveller.book(r));
        route("POST", "/api/trips/{id}/open", MEMBERS, traveller::openTrip);
        route("POST", "/api/trips/{id}/seat", MEMBERS, traveller::changeSeat);
        route("POST", "/api/trips/{id}/scan", MEMBERS, traveller::nextScan);

        route("GET", "/api/staff/operations", STAFF, (r, id) -> staff.operations(r));
        route("POST", "/api/staff/verify", STAFF, (r, id) -> staff.verify(r));
        route("POST", "/api/staff/incidents", STAFF, (r, id) -> staff.addIncident(r));
        routes.add(new Route("POST", Pattern.compile("/api/staff/incidents/([0-9]{1,9})/next"), STAFF, SMALL, staff::advanceIncident));
        route("POST", "/api/staff/bags/{id}", STAFF, staff::setBagState);

        route("GET", "/api/admin/overview", ADMINS, (r, id) -> staff.overview(r));
        route("POST", "/api/admin/accounts", ADMINS, (r, id) -> staff.createAccount(r));
        route("POST", "/api/admin/accounts/{id}/status", ADMINS, staff::toggleAccount);
        route("POST", "/api/admin/accounts/{id}/password", ADMINS, staff::resetPassword);
        route("DELETE", "/api/admin/accounts/{id}", ADMINS, staff::deleteAccount);
        routes.add(new Route("POST", Pattern.compile("/api/admin/airlines"), ADMINS, 700_000, (r, id) -> staff.addAirline(r)));
        route("POST", "/api/admin/airlines/{id}/status", ADMINS, staff::toggleAirline);
        route("DELETE", "/api/admin/airlines/{id}", ADMINS, staff::deleteAirline);
    }

    private void route(String method, String path, Set<String> roles, Handler handler) {
        routes.add(new Route(method, Pattern.compile(path.replace("{id}", "([A-Za-z0-9 _-]{1,40})")), roles, SMALL, handler));
    }

    private void handle(HttpExchange exchange) throws IOException {
        try (exchange) {
            securityHeaders(exchange);
            try {
                String path = exchange.getRequestURI().getPath();
                Request req = new Request(exchange, clientIp(exchange));
                limits.take("all:" + req.ip, 1200, 60_000);
                checkHost(exchange);
                if (path == null) throw new ApiException(400, "Bad request");
                if (path.startsWith("/api/")) api(req, path);
                else page(req, path);
            } catch (ApiException e) {
                sendJson(exchange, e.status, Map.of("error", e.getMessage()));
            } catch (RuntimeException e) {
                // Details go to the server log only.
                e.printStackTrace();
                sendJson(exchange, 500, Map.of("error", "Something went wrong. Please try again."));
            }
        }
    }

    private void api(Request req, String path) throws IOException {
        req.exchange.getResponseHeaders().set("Cache-Control", "no-store");
        String method = req.exchange.getRequestMethod();
        boolean pathExists = false;
        for (Route route : routes) {
            Matcher match = route.path.matcher(path);
            if (!match.matches()) continue;
            pathExists = true;
            if (!route.method.equals(method)) continue;
            if (!method.equals("GET")) checkSameSite(req.exchange);
            req.account = sessions.account(req);
            if (!route.roles.isEmpty()) {
                if (req.account == null) throw new ApiException(401, "Please log in again.");
                if (!route.roles.contains(req.role())) {
                    db.tx(tx -> {
                        Audit.add(tx, req, "ACCESS_DENIED", method + " " + path);
                        return null;
                    });
                    throw new ApiException(403, "You do not have access to this.");
                }
            }
            if (!method.equals("GET")) req.readBody(route.maxBody);
            sendJson(req.exchange, 200, route.handler.handle(req, match.groupCount() > 0 ? match.group(1) : null));
            return;
        }
        throw pathExists ? new ApiException(405, "Method not allowed") : new ApiException(404, "Not found");
    }

    private void page(Request req, String path) throws IOException {
        String method = req.exchange.getRequestMethod();
        if (!method.equals("GET") && !method.equals("HEAD")) throw new ApiException(405, "Method not allowed");
        String name = StaticFiles.resolve(path);
        if (name == null) throw new ApiException(404, "Not found");
        String role = STAFF_PAGES.get(name);
        if (role != null) {
            // Staff pages are not even sent without the right session.
            Map<String, Object> account = sessions.account(req);
            if (account == null || !role.equals(account.get("role"))) {
                req.exchange.getResponseHeaders().set("Cache-Control", "no-store");
                req.exchange.getResponseHeaders().set("Location", "/index.html#login");
                req.exchange.sendResponseHeaders(302, -1);
                return;
            }
        }
        files.send(req.exchange, name);
    }

    /** Stops other websites from using a visitor's session: they cannot send this header or a matching Origin. */
    private void checkSameSite(HttpExchange exchange) {
        var headers = exchange.getRequestHeaders();
        String origin = headers.getFirst("Origin");
        String expected = config.publicMode() ? config.origin() : "http://" + headers.getFirst("Host");
        String type = headers.getFirst("Content-Type");
        if (!"aerolink".equals(headers.getFirst("X-Requested-With")) || (origin != null && !origin.equals(expected))
                || type == null || !type.startsWith("application/json")) {
            throw new ApiException(403, "This request was blocked for your safety. Refresh the page and try again.");
        }
    }

    /** Refuses unknown host names, which blocks DNS rebinding attacks on a local server. */
    private void checkHost(HttpExchange exchange) {
        String host = exchange.getRequestHeaders().getFirst("Host");
        boolean known = host != null && (config.publicMode() ? config.origin().equals("https://" + host) : host.matches("(localhost|127\\.0\\.0\\.1)(:\\d+)?"));
        if (!known) throw new ApiException(421, "Unknown host");
    }

    private String clientIp(HttpExchange exchange) {
        // Some hosts, such as Fly.io, put the visitor's address in a header of their own.
        if (!config.clientIpHeader().isEmpty()) {
            String value = exchange.getRequestHeaders().getFirst(config.clientIpHeader());
            if (value != null && value.trim().matches("[0-9a-fA-F.:]{3,45}")) return value.trim();
        }
        if (config.trustProxy()) {
            List<String> forwarded = exchange.getRequestHeaders().get("X-Forwarded-For");
            if (forwarded != null) {
                // The last entry is the one our own proxy added; earlier ones can be made up.
                String[] hops = String.join(",", forwarded).split(",");
                String last = hops[hops.length - 1].trim();
                if (last.matches("[0-9a-fA-F.:]{3,45}")) return last;
            }
        }
        return exchange.getRemoteAddress().getAddress().getHostAddress().replaceAll("%.*", "");
    }

    private void securityHeaders(HttpExchange exchange) {
        var headers = exchange.getResponseHeaders();
        headers.set("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
                + "font-src https://fonts.gstatic.com; img-src 'self' data: https:; connect-src 'self'; manifest-src 'self'; "
                + "base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
        headers.set("X-Content-Type-Options", "nosniff");
        headers.set("X-Frame-Options", "DENY");
        headers.set("Referrer-Policy", "same-origin");
        headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
        headers.set("Cross-Origin-Opener-Policy", "same-origin");
        headers.set("Cross-Origin-Resource-Policy", "same-origin");
        if (config.publicMode()) headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }

    private static void sendJson(HttpExchange exchange, int status, Object body) throws IOException {
        byte[] bytes = Json.write(body).getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/json; charset=utf-8");
        boolean head = exchange.getRequestMethod().equals("HEAD");
        exchange.sendResponseHeaders(status, head ? -1 : bytes.length);
        if (!head) exchange.getResponseBody().write(bytes);
    }

    public static void main(String[] args) throws IOException {
        // Limits for slow or stuck connections.
        System.setProperty("sun.net.httpserver.maxReqTime", "20");
        System.setProperty("sun.net.httpserver.maxRspTime", "60");
        System.setProperty("jdk.httpserver.maxConnections", "500");

        Config config = Config.fromEnvironment();
        if (config.dbUrl().startsWith(Config.H2_FILE)) Files.createDirectories(Path.of(config.dbUrl().substring(Config.H2_FILE.length())).getParent());
        Database db = new Database(config.dbUrl(), config.dbUser(), config.dbPassword());
        Seed.run(db, config);
        Server app = new Server(config, db);

        InetAddress address = config.publicMode() ? InetAddress.getByName("0.0.0.0") : InetAddress.getByName("127.0.0.1");
        HttpServer http = HttpServer.create(new InetSocketAddress(address, config.port()), 200);
        http.createContext("/", app::handle);
        http.setExecutor(Executors.newFixedThreadPool(32));
        http.start();
        Runtime.getRuntime().addShutdownHook(new Thread(() -> {
            http.stop(1);
            db.close();
        }));
        System.out.println("AeroLink is running at " + (config.publicMode() ? config.origin() : "http://localhost:" + config.port()));
    }
}
