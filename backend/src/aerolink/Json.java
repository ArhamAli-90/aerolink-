package aerolink;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Small strict JSON reader and writer: maps, lists, strings, numbers, booleans and null. */
final class Json {
    private static final int MAX_DEPTH = 20;

    private final String text;
    private int pos;

    private Json(String text) {
        this.text = text;
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> parseObject(String text) {
        try {
            Json json = new Json(text);
            Object value = json.value(0);
            json.space();
            if (json.pos != text.length() || !(value instanceof Map)) throw new IllegalArgumentException();
            return (Map<String, Object>) value;
        } catch (IllegalArgumentException | StringIndexOutOfBoundsException e) {
            throw new ApiException(400, "The request could not be read.");
        }
    }

    private Object value(int depth) {
        if (depth > MAX_DEPTH) throw new IllegalArgumentException();
        space();
        char c = text.charAt(pos);
        switch (c) {
            case '{': {
                Map<String, Object> map = new LinkedHashMap<>();
                pos++;
                space();
                if (text.charAt(pos) == '}') { pos++; return map; }
                while (true) {
                    space();
                    String key = string();
                    space();
                    expect(':');
                    map.put(key, value(depth + 1));
                    space();
                    if (text.charAt(pos) == ',') { pos++; continue; }
                    expect('}');
                    return map;
                }
            }
            case '[': {
                List<Object> list = new ArrayList<>();
                pos++;
                space();
                if (text.charAt(pos) == ']') { pos++; return list; }
                while (true) {
                    list.add(value(depth + 1));
                    space();
                    if (text.charAt(pos) == ',') { pos++; continue; }
                    expect(']');
                    return list;
                }
            }
            case '"': return string();
            case 't': return word("true", true);
            case 'f': return word("false", false);
            case 'n': return word("null", null);
            default: {
                int start = pos;
                while (pos < text.length() && "+-.eE0123456789".indexOf(text.charAt(pos)) >= 0) pos++;
                double number = Double.parseDouble(text.substring(start, pos));
                if (!Double.isFinite(number)) throw new IllegalArgumentException();
                return number;
            }
        }
    }

    private Object word(String word, Object result) {
        if (!text.startsWith(word, pos)) throw new IllegalArgumentException();
        pos += word.length();
        return result;
    }

    private String string() {
        expect('"');
        StringBuilder out = new StringBuilder();
        while (true) {
            char c = text.charAt(pos++);
            if (c == '"') return out.toString();
            if (c < 0x20) throw new IllegalArgumentException();
            if (c != '\\') { out.append(c); continue; }
            char e = text.charAt(pos++);
            switch (e) {
                case '"', '\\', '/' -> out.append(e);
                case 'b' -> out.append('\b');
                case 'f' -> out.append('\f');
                case 'n' -> out.append('\n');
                case 'r' -> out.append('\r');
                case 't' -> out.append('\t');
                case 'u' -> {
                    out.append((char) Integer.parseInt(text.substring(pos, pos + 4), 16));
                    pos += 4;
                }
                default -> throw new IllegalArgumentException();
            }
        }
    }

    private void expect(char c) {
        if (text.charAt(pos++) != c) throw new IllegalArgumentException();
    }

    private void space() {
        while (pos < text.length() && " \t\r\n".indexOf(text.charAt(pos)) >= 0) pos++;
    }

    static String write(Object value) {
        StringBuilder out = new StringBuilder();
        write(value, out);
        return out.toString();
    }

    private static void write(Object value, StringBuilder out) {
        if (value == null || value instanceof Number || value instanceof Boolean) {
            out.append(value);
        } else if (value instanceof Map<?, ?> map) {
            out.append('{');
            String comma = "";
            for (Map.Entry<?, ?> entry : map.entrySet()) {
                out.append(comma);
                quote(String.valueOf(entry.getKey()), out);
                out.append(':');
                write(entry.getValue(), out);
                comma = ",";
            }
            out.append('}');
        } else if (value instanceof Iterable<?> list) {
            out.append('[');
            String comma = "";
            for (Object item : list) {
                out.append(comma);
                write(item, out);
                comma = ",";
            }
            out.append(']');
        } else {
            quote(value.toString(), out);
        }
    }

    private static void quote(String text, StringBuilder out) {
        out.append('"');
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (c == '"' || c == '\\') out.append('\\').append(c);
            else if (c < 0x20 || c == '<' || c == '\u2028' || c == '\u2029') out.append(String.format("\\u%04x", (int) c));
            else out.append(c);
        }
        out.append('"');
    }
}
