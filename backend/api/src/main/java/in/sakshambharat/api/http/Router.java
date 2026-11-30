package in.sakshambharat.api.http;

import com.fasterxml.jackson.databind.ObjectMapper;
import in.sakshambharat.application.auth.Authenticate;
import in.sakshambharat.application.shared.Caller;
import in.sakshambharat.domain.error.DomainException;
import io.javalin.config.RoutesConfig;
import io.javalin.http.Context;
import io.javalin.http.HandlerType;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import java.io.IOException;
import java.util.concurrent.TimeUnit;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;

/**
 * Registers routes with the cross-cutting behaviour every endpoint needs, so endpoints contain only
 * their own logic:
 * <ul>
 *   <li>a correlation ID (from {@code X-Correlation-Id} or new), echoed and put in the log context;
 *   <li>bearer-token authentication resolving the {@link Caller};
 *   <li>{@code Idempotency-Key} handling on every authenticated write;
 *   <li>exception → {@code ApiError} mapping, JSON serialisation, and an access log line.
 * </ul>
 */
public final class Router {
    private static final Logger access = LoggerFactory.getLogger("access");
    private static final String BEARER = "Bearer ";

    private final RoutesConfig routes;
    private final ObjectMapper json;
    private final Authenticate authenticate;
    private final Idempotency idempotency;
    private final MeterRegistry metrics;

    public Router(RoutesConfig routes, ObjectMapper json, Authenticate authenticate, Idempotency idempotency,
            MeterRegistry metrics) {
        this.routes = routes;
        this.json = json;
        this.authenticate = authenticate;
        this.idempotency = idempotency;
        this.metrics = metrics;
    }

    public ObjectMapper json() {
        return json;
    }

    // ---- registration ----------------------------------------------------------------------------

    public void publicGet(String path, PublicEndpoint endpoint) {
        routes.get(path, ctx -> run(ctx, () -> serialise(endpoint.handle(ctx))));
    }

    public void publicPost(String path, PublicEndpoint endpoint) {
        routes.post(path, ctx -> run(ctx, () -> serialise(endpoint.handle(ctx))));
    }

    public void get(String path, Endpoint endpoint) {
        routes.get(path, ctx -> run(ctx, () -> serialise(endpoint.handle(ctx, caller(ctx)))));
    }

    public void post(String path, Endpoint endpoint) {
        routes.post(path, ctx -> run(ctx, () -> write(ctx, endpoint)));
    }

    public void patch(String path, Endpoint endpoint) {
        routes.patch(path, ctx -> run(ctx, () -> write(ctx, endpoint)));
    }

    /** Reads and parses the body; Jackson errors become 400 VALIDATION_FAILED naming the field. */
    public <T> T body(Context ctx, Class<T> type) throws IOException {
        var bytes = ctx.bodyAsBytes();
        if (bytes.length == 0) throw DomainException.validation(java.util.Map.of("body", java.util.List.of("Required")));
        return json.readValue(bytes, type);
    }

    // ---- request pipeline --------------------------------------------------------------------------

    private Idempotency.StoredReply write(Context ctx, Endpoint endpoint) throws Exception {
        var caller = caller(ctx);
        var method = ctx.method() == HandlerType.PATCH ? "PATCH" : "POST";
        return idempotency.execute(caller, ctx.header(Headers.IDEMPOTENCY_KEY), method, ctx.path(), ctx.bodyAsBytes(),
                () -> serialise(endpoint.handle(ctx, caller)));
    }

    private Caller caller(Context ctx) {
        var header = ctx.header(Headers.AUTHORIZATION);
        if (header == null || !header.startsWith(BEARER)) {
            throw DomainException.unauthenticated("Missing bearer token");
        }
        return authenticate.execute(header.substring(BEARER.length()).strip(), ctx.attribute(Headers.CORRELATION_ID));
    }

    @FunctionalInterface
    private interface Work {
        Idempotency.StoredReply run() throws Exception;
    }

    private void run(Context ctx, Work work) {
        var started = System.nanoTime();
        var correlationId = correlationId(ctx);
        ctx.attribute(Headers.CORRELATION_ID, correlationId);
        ctx.header(Headers.CORRELATION_ID, correlationId);
        MDC.put("correlationId", correlationId);
        try {
            respond(ctx, work.run());
        } catch (Exception e) {
            respond(ctx, serialiseError(ErrorMapper.toReply(e, correlationId)));
        } finally {
            var elapsed = System.nanoTime() - started;
            access.info("{} {} {} {}ms", ctx.method(), ctx.path(), ctx.statusCode(), elapsed / 1_000_000);
            // Tagged by route template (not raw path), so IDs never become metric dimensions.
            Timer.builder("saksham.http.server.requests")
                    .tags("method", ctx.method().name(), "route", ctx.endpoint().path,
                            "status", String.valueOf(ctx.statusCode()), "outcome", outcome(ctx.statusCode()))
                    .publishPercentileHistogram().register(metrics).record(elapsed, TimeUnit.NANOSECONDS);
            MDC.remove("correlationId");
        }
    }

    private static String outcome(int status) {
        return status >= 500 ? "server_error" : status >= 400 ? "client_error" : "success";
    }

    private static String correlationId(Context ctx) {
        var given = ctx.header(Headers.CORRELATION_ID);
        return given != null && !given.isBlank() && given.length() <= 128 ? given : UUID.randomUUID().toString();
    }

    private Idempotency.StoredReply serialise(Reply reply) throws IOException {
        var body = reply.body() == null ? new byte[0] : json.writeValueAsBytes(reply.body());
        return new Idempotency.StoredReply(reply.status(), body);
    }

    /** The error path must never fail: fall back to a fixed body if serialisation does. */
    private Idempotency.StoredReply serialiseError(Reply reply) {
        try {
            return serialise(reply);
        } catch (IOException e) {
            var fallback = "{\"code\":\"INTERNAL\",\"message\":\"Something went wrong\",\"correlationId\":\"unknown\"}";
            return new Idempotency.StoredReply(500, fallback.getBytes(java.nio.charset.StandardCharsets.UTF_8));
        }
    }

    private static void respond(Context ctx, Idempotency.StoredReply reply) {
        ctx.status(reply.status());
        if (reply.body().length > 0) {
            ctx.contentType("application/json");
            ctx.result(reply.body());
        }
    }
}
