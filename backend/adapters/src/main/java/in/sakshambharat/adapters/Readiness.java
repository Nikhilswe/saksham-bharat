package in.sakshambharat.adapters;

import com.google.inject.Inject;
import com.google.inject.Singleton;
import in.sakshambharat.adapters.postgres.Database;
import in.sakshambharat.platform.config.AppConfig;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import software.amazon.awssdk.services.s3.S3Client;

/** Dependency checks for {@code /health/ready}, run in parallel; callers never see SDK types. */
@Singleton
public final class Readiness {
    public record Check(boolean ok, String error) {}

    private final Map<String, Runnable> probes = new LinkedHashMap<>();

    @Inject
    Readiness(Database database, S3Client s3, AppConfig config) {
        probes.put("postgres", database::ping);
        probes.put("mediaBucket", () -> s3.headBucket(b -> b.bucket(config.media().bucket())));
    }

    public Map<String, Check> run() throws InterruptedException {
        var results = new LinkedHashMap<String, Check>();
        try (var parallel = Executors.newVirtualThreadPerTaskExecutor()) {
            var futures = new LinkedHashMap<String, Future<Check>>();
            probes.forEach((name, probe) -> futures.put(name, parallel.submit(() -> {
                try {
                    probe.run();
                    return new Check(true, null);
                } catch (RuntimeException e) {
                    return new Check(false, e.getClass().getSimpleName());
                }
            })));
            for (var e : futures.entrySet()) {
                try {
                    results.put(e.getKey(), e.getValue().get());
                } catch (java.util.concurrent.ExecutionException ex) {
                    results.put(e.getKey(), new Check(false, ex.getCause().getClass().getSimpleName()));
                }
            }
        }
        return results;
    }
}
