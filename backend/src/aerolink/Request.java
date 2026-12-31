package aerolink;

import com.sun.net.httpserver.HttpExchange;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.List;
import java.util.Map;

/** One API call: who is asking, from where, and the validated body. */
final class Request {
    final HttpExchange exchange;
    final String ip;
    /** The signed-in account's row, or null for a visitor. */
    Map<String, Object> account;
    private Map<String, Object> body;

    Request(HttpExchange exchange, String ip) {
        this.exchange = exchange;
        this.ip = ip;
    }

    String accountId() {
        return (String) account.get("id");
    }

    String role() {
        return (String) account.get("role");
    }

    void readBody(int maxBytes) throws IOException {
        byte[] bytes = exchange.getRequestBody().readNBytes(maxBytes + 1);
        if (bytes.length > maxBytes) throw new ApiException(413, "That is too large to save.");
        body = bytes.length == 0 ? Map.of() : Json.parseObject(new String(bytes, StandardCharsets.UTF_8));
    }

    /** Trimmed text, 1 to max characters, without control characters. */
    String text(String name, String label, int max) {
        String value = optional(name, label, max);
        if (value.isEmpty()) throw new ApiException(400, label + " is required.");
        return value;
    }

    String optional(String name, String label, int max) {
        Object raw = body.get(name);
        if (raw == null) return "";
        if (!(raw instanceof String s)) throw new ApiException(400, label + " is not valid.");
        String value = s.trim();
        if (value.length() > max) throw new ApiException(400, label + " can have at most " + max + " characters.");
        if (value.chars().anyMatch(c -> c < 0x20 || c == 0x7f)) throw new ApiException(400, label + " is not valid.");
        return value;
    }

    /** Passwords are used exactly as typed. */
    String password(String name) {
        Object raw = body.get(name);
        if (!(raw instanceof String s) || s.isEmpty()) throw new ApiException(400, "Enter your password.");
        if (s.length() > 128) throw new ApiException(400, "Password can have at most 128 characters.");
        return s;
    }

    String oneOf(String name, String... allowed) {
        Object raw = body.get(name);
        if (!(raw instanceof String s) || !Arrays.asList(allowed).contains(s)) throw new ApiException(400, "Choose one of the listed options.");
        return s;
    }

    int integer(String name, int min, int max) {
        Object raw = body.get(name);
        if (!(raw instanceof Double d) || d != Math.rint(d) || d < min || d > max) throw new ApiException(400, "A number in the request is not valid.");
        return d.intValue();
    }

    boolean flag(String name) {
        return Boolean.TRUE.equals(body.get(name));
    }

    List<?> list(String name) {
        if (!(body.get(name) instanceof List<?> l)) throw new ApiException(400, "The request could not be read.");
        return l;
    }
}
