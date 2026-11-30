package in.sakshambharat.api.routes;

import com.google.inject.Inject;
import in.sakshambharat.adapters.Readiness;
import in.sakshambharat.api.http.Reply;
import in.sakshambharat.api.http.RouteGroup;
import in.sakshambharat.api.http.Router;
import in.sakshambharat.platform.config.AppConfig;
import java.io.IOException;
import java.util.Map;

/**
 * Liveness, readiness (database and media bucket checked in parallel), and the API contract
 * ({@code /openapi.json}, generated from packages/contracts) with an explorer at {@code /docs}.
 */
public final class HealthRoutes implements RouteGroup {
    private final Readiness readiness;
    private final AppConfig config;

    @Inject
    HealthRoutes(Readiness readiness, AppConfig config) {
        this.readiness = readiness;
        this.config = config;
    }

    @Override
    public void register(Router r) {
        r.publicGet("/health/live", ctx -> Reply.ok(Map.of("status", "ok")));
        r.publicGet("/health/ready", ctx -> {
            var checks = readiness.run();
            var ready = checks.values().stream().allMatch(Readiness.Check::ok);
            return new Reply(ready ? 200 : 503, Map.of("status", ready ? "ready" : "degraded", "checks", checks));
        });

        if (config.http().exposeDocs()) {
            r.publicGet("/openapi.json", ctx -> Reply.ok(r.json().readTree(resource("openapi.json"))));
            r.publicGet("/docs", ctx -> {
                ctx.contentType("text/html");
                ctx.result(DOCS_PAGE);
                return new Reply(200, null);
            });
        }
    }

    private static byte[] resource(String name) throws IOException {
        try (var in = HealthRoutes.class.getClassLoader().getResourceAsStream(name)) {
            if (in == null) throw new IOException(name + " is not on the classpath");
            return in.readAllBytes();
        }
    }

    /** Scalar API reference, loaded from a pinned CDN version. */
    private static final String DOCS_PAGE = """
            <!doctype html><html><head><title>Saksham API</title><meta charset="utf-8"></head>
            <body><script id="api-reference" data-url="/openapi.json"></script>
            <script src="https://cdn.jsdelivr.net/npm/@scalar/api-reference@1.25.0"></script></body></html>""";
}
