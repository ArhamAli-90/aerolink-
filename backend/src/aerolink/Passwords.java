package aerolink;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.Semaphore;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;

/** Password hashing (PBKDF2, own salt per account) and random tokens. */
final class Passwords {
    static final SecureRandom RANDOM = new SecureRandom();
    private static final int ITERATIONS = 600_000;
    // Hashing is slow on purpose. A cap stops a flood of logins from using every CPU core.
    private static final Semaphore SLOTS = new Semaphore(Math.max(2, Runtime.getRuntime().availableProcessors() / 2));
    private static final Set<String> COMMON = Set.of("password1", "password123", "qwerty123", "welcome1", "admin123", "abc12345", "aerolink1");
    /** Compared against when an email is unknown, so both cases take the same time. */
    private static final String DUMMY = hash("no-such-account");

    private Passwords() {}

    /** Returns what is wrong with a new password, or null when it is acceptable. */
    static String problem(String password) {
        if (password.length() < 8 || !password.matches("(?s).*[A-Z].*") || !password.matches("(?s).*[0-9].*")) {
            return "Password must have 8+ characters, 1 uppercase letter, and 1 number.";
        }
        if (password.length() > 128) return "Password can have at most 128 characters.";
        if (COMMON.contains(password.toLowerCase(Locale.ROOT))) return "That password is too common. Choose another.";
        return null;
    }

    static String hash(String password) {
        byte[] salt = new byte[16];
        RANDOM.nextBytes(salt);
        Base64.Encoder b64 = Base64.getEncoder();
        return "pbkdf2$" + ITERATIONS + "$" + b64.encodeToString(salt) + "$" + b64.encodeToString(derive(password, salt, ITERATIONS));
    }

    /** A null hash (unknown account, or one without a password yet) never matches but costs the same. */
    static boolean matches(String password, String stored) {
        String[] parts = (stored == null ? DUMMY : stored).split("\\$");
        byte[] expected = Base64.getDecoder().decode(parts[3]);
        byte[] actual = derive(password, Base64.getDecoder().decode(parts[2]), Integer.parseInt(parts[1]));
        return MessageDigest.isEqual(expected, actual) && stored != null;
    }

    private static byte[] derive(String password, byte[] salt, int iterations) {
        SLOTS.acquireUninterruptibly();
        try {
            PBEKeySpec spec = new PBEKeySpec(password.toCharArray(), salt, iterations, 256);
            return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        } finally {
            SLOTS.release();
        }
    }

    static String newToken() {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    static String sha256(String text) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }
}
