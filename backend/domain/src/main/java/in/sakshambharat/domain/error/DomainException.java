package in.sakshambharat.domain.error;

import java.util.Map;
import java.util.Objects;

/**
 * The one exception type the domain and use cases throw. The API maps {@link #code()} to an
 * HTTP status and an {@code ApiError} body, so callers never deal with transport concerns.
 */
public final class DomainException extends RuntimeException {
    private static final long serialVersionUID = 1L;

    private final ErrorCode code;
    private final transient Map<String, java.util.List<String>> fieldErrors;

    private DomainException(ErrorCode code, String message, Map<String, java.util.List<String>> fieldErrors) {
        super(message);
        this.code = Objects.requireNonNull(code);
        this.fieldErrors = Map.copyOf(fieldErrors);
    }

    public ErrorCode code() {
        return code;
    }

    public Map<String, java.util.List<String>> fieldErrors() {
        return fieldErrors;
    }

    public static DomainException of(ErrorCode code, String message) {
        return new DomainException(code, message, Map.of());
    }

    public static DomainException validation(Map<String, java.util.List<String>> fieldErrors) {
        return new DomainException(ErrorCode.VALIDATION_FAILED, "Validation failed", fieldErrors);
    }

    public static DomainException notFound(String what) {
        return of(ErrorCode.NOT_FOUND, what + " not found");
    }

    public static DomainException conflict(String message) {
        return of(ErrorCode.CONFLICT, message);
    }

    public static DomainException forbidden(String message) {
        return of(ErrorCode.FORBIDDEN, message);
    }

    public static DomainException unauthenticated(String message) {
        return of(ErrorCode.UNAUTHENTICATED, message);
    }
}
