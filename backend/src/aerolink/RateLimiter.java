package aerolink;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/** Counts events per key in fixed time windows. */
final class RateLimiter {
    private record Window(long endsAt, int count) {}

    private final Map<String, Window> windows = new ConcurrentHashMap<>();

    /** Counts one event, or refuses with 429 when the limit is used up. One atomic step, so parallel requests cannot slip past. */
    void take(String key, int limit, long windowMs) {
        long now = System.currentTimeMillis();
        if (windows.size() > 20_000) windows.values().removeIf(w -> w.endsAt <= now);
        Window window = windows.merge(key, new Window(now + windowMs, 1), (old, first) -> old.endsAt <= now ? first : new Window(old.endsAt, Math.min(old.count, limit) + 1));
        if (window.count > limit) {
            long seconds = Math.max(1, (window.endsAt - now + 999) / 1000);
            throw new ApiException(429, "Too many attempts. Try again in " + (seconds < 60 ? seconds + " seconds." : (seconds + 59) / 60 + " min."));
        }
    }

    void clear(String key) {
        windows.remove(key);
    }
}
