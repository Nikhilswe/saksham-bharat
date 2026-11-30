package in.sakshambharat.api.http;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.google.inject.Inject;
import com.google.inject.Singleton;
import in.sakshambharat.adapters.postgres.PgIdempotencyStore;
import in.sakshambharat.application.auth.Authenticate;
import in.sakshambharat.domain.error.ErrorCode;
import in.sakshambharat.platform.concurrent.ManagedService;
import in.sakshambharat.platform.config.AppConfig;
import io.javalin.Javalin;
import io.micrometer.core.instrument.MeterRegistry;
import io.javalin.json.JavalinJackson;
import java.util.Set;

/** The HTTP server: Javalin on Jetty 12 with a virtual thread per request (ADR 0024). */
@Singleton
public final class HttpServer implements ManagedService {
    private final AppConfig config;
    private final ObjectMapper json;
    private final Authenticate authenticate;
    private final PgIdempotencyStore idempotency;
    private final Set<RouteGroup> groups;
    private final MeterRegistry metrics;
    private Javalin app;

    @Inject
    HttpServer(AppConfig config, ObjectMapper json, Authenticate authenticate, PgIdempotencyStore idempotency,
            Set<RouteGroup> groups, MeterRegistry metrics) {
        this.config = config;
        this.json = json;
        this.authenticate = authenticate;
        this.idempotency = idempotency;
        this.groups = groups;
        this.metrics = metrics;
    }

    @Override
    public String name() {
        return "http";
    }

    @Override
    public void start() {
        app = Javalin.create(cfg -> {
            cfg.concurrency.useVirtualThreads = true;
            cfg.http.maxRequestSize = config.http().maxRequestBytes();
            cfg.jsonMapper(new JavalinJackson(json, true));
            cfg.startup.showJavalinBanner = false;
            var router = new Router(cfg.routes, json, authenticate, new Idempotency(idempotency, metrics), metrics);
            groups.forEach(g -> g.register(router));
            cfg.routes.error(404, "*", ctx -> {
                ctx.contentType("application/json");
                ctx.result(json.writeValueAsBytes(new ErrorMapper.ApiError(ErrorCode.NOT_FOUND,
                        "No route for " + ctx.method() + " " + ctx.path(), ctx.header(Headers.CORRELATION_ID) == null
                                ? "none" : ctx.header(Headers.CORRELATION_ID), null, null)));
            });
        }).start(config.http().port());
    }

    @Override
    public void stop() {
        if (app != null) app.stop();
    }

    /** The bound port (tests start on port 0). */
    public int port() {
        return app.port();
    }
}
