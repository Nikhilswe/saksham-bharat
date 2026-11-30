package in.sakshambharat.api.http;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.exc.MismatchedInputException;
import com.fasterxml.jackson.databind.exc.ValueInstantiationException;
import in.sakshambharat.domain.error.DomainException;
import in.sakshambharat.domain.error.ErrorCode;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Maps exceptions to HTTP statuses and {@code ApiError} bodies (packages/contracts). Internal
 * details never reach clients: unexpected errors are logged with the correlation ID and answered
 * with a generic INTERNAL error.
 */
public final class ErrorMapper {
    private static final Logger log = LoggerFactory.getLogger(ErrorMapper.class);

    /** The contract's {@code ApiError}. */
    @JsonInclude(JsonInclude.Include.NON_ABSENT)
    public record ApiError(ErrorCode code, String message, String correlationId,
            Map<String, List<String>> fieldErrors, Integer retryAfterS) {}

    private ErrorMapper() {}

    public static int statusOf(ErrorCode code) {
        return switch (code) {
            case VALIDATION_FAILED -> 400;
            case UNAUTHENTICATED -> 401;
            case QUOTA_EXCEEDED -> 402;
            case FORBIDDEN, CONSENT_REQUIRED -> 403;
            case NOT_FOUND -> 404;
            case CONFLICT, ILLEGAL_TRANSITION -> 409;
            case RATE_LIMITED -> 429;
            case UPSTREAM_UNAVAILABLE -> 503;
            case INTERNAL -> 500;
        };
    }

    public static Reply toReply(Exception e, String correlationId) {
        if (e instanceof DomainException d) {
            var fieldErrors = d.fieldErrors().isEmpty() ? null : d.fieldErrors();
            var retryAfter = d.code() == ErrorCode.UPSTREAM_UNAVAILABLE || d.code() == ErrorCode.RATE_LIMITED ? 30 : null;
            return new Reply(statusOf(d.code()), new ApiError(d.code(), d.getMessage(), correlationId, fieldErrors, retryAfter));
        }
        if (e instanceof JsonProcessingException j) return badJson(j, correlationId);
        log.error("unhandled error (correlationId={})", correlationId, e);
        return new Reply(500, new ApiError(ErrorCode.INTERNAL, "Something went wrong", correlationId, null, null));
    }

    /** Malformed or invalid JSON: name the offending field, never echo internals. */
    private static Reply badJson(JsonProcessingException e, String correlationId) {
        var field = e instanceof MismatchedInputException m && !m.getPath().isEmpty()
                ? m.getPath().stream().map(r -> r.getFieldName() != null ? r.getFieldName() : "[" + r.getIndex() + "]")
                        .collect(Collectors.joining("."))
                : "body";
        var reason = e instanceof ValueInstantiationException v && v.getCause() != null
                ? v.getCause().getMessage()
                : e instanceof MismatchedInputException ? "Invalid or missing value" : "Malformed JSON";
        return new Reply(400, new ApiError(ErrorCode.VALIDATION_FAILED, "Invalid request body", correlationId,
                Map.of(field, List.of(reason)), null));
    }
}
