package in.sakshambharat.adapters.metrics;

import com.sun.net.httpserver.HttpServer;
import in.sakshambharat.platform.concurrent.ManagedService;
import io.micrometer.prometheusmetrics.PrometheusMeterRegistry;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;

/**
 * Serves {@code GET /metrics} in Prometheus format on a private port (test environment). Kept off
 * the public API port, so metrics are never exposed through the load balancer.
 */
public final class PrometheusEndpoint implements ManagedService {
    private final PrometheusMeterRegistry registry;
    private final int port;
    private HttpServer server;

    public PrometheusEndpoint(PrometheusMeterRegistry registry, int port) {
        this.registry = registry;
        this.port = port;
    }

    @Override
    public String name() {
        return "prometheus-endpoint";
    }

    @Override
    public void start() {
        try {
            server = HttpServer.create(new InetSocketAddress(port), 0);
        } catch (IOException e) {
            throw new IllegalStateException("Cannot open metrics port " + port, e);
        }
        server.createContext("/metrics", exchange -> {
            var body = registry.scrape().getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "text/plain; version=0.0.4");
            exchange.sendResponseHeaders(200, body.length);
            try (var out = exchange.getResponseBody()) {
                out.write(body);
            }
        });
        server.setExecutor(java.util.concurrent.Executors.newVirtualThreadPerTaskExecutor());
        server.start();
    }

    @Override
    public void stop() {
        if (server != null) server.stop(1);
    }
}
