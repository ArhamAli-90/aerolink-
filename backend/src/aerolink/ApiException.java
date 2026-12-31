package aerolink;

/** An expected failure whose message is safe to show to the person using the site. */
final class ApiException extends RuntimeException {
    final int status;

    ApiException(int status, String message) {
        super(message, null, false, false);
        this.status = status;
    }
}
