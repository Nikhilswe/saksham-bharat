package in.sakshambharat.api;

import com.google.inject.Guice;
import com.google.inject.Injector;
import com.google.inject.Module;
import com.google.inject.Stage;
import in.sakshambharat.adapters.AdaptersModule;
import in.sakshambharat.adapters.aws.LocalResourceProvisioner;
import in.sakshambharat.adapters.metrics.MetricsModule;
import in.sakshambharat.adapters.postgres.Database;
import in.sakshambharat.platform.concurrent.Lifecycle;
import in.sakshambharat.platform.config.AppConfig;
import in.sakshambharat.platform.config.ConfigLoader;
import in.sakshambharat.platform.guice.PlatformModule;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Starts the Saksham API. Environment from {@code SAKSHAM_ENV} (test | beta | prod).
 *
 * <p>{@code api migrate} applies database migrations and exits instead. Prod runs it as a one-off
 * task in the deploy pipeline before the new version starts ({@code database.migrateOnStart = false}).
 */
public final class ApiMain {
    private static final Logger log = LoggerFactory.getLogger(ApiMain.class);

    private ApiMain() {}

    public static void main(String[] args) throws InterruptedException {
        var config = ConfigLoader.load();
        if (args.length == 1 && args[0].equals("migrate")) {
            migrate(config);
            return;
        }
        if (args.length > 0) throw new IllegalArgumentException("Usage: api [migrate]");
        var injector = boot(config);
        log.info("Saksham API ({}) listening on port {}", config.env(), config.http().port());
        injector.getInstance(Lifecycle.class).awaitShutdown();
    }

    static void migrate(AppConfig config) {
        try (var db = new Database(config.database())) {
            if (!config.database().migrateOnStart()) db.migrate(); // otherwise the constructor already did
        }
        log.info("Migrations applied ({})", config.env());
    }

    /** Everything the API is built from; the wiring test checks the same list. */
    public static List<Module> modules(AppConfig config) {
        return List.of(new PlatformModule(config), new AdaptersModule(config), new MetricsModule(config, "api"),
                new ApiModule());
    }

    /** Builds the object graph and starts every service; tests call this directly. */
    public static Injector boot(AppConfig config) {
        // PRODUCTION stage: every singleton is created eagerly, so wiring errors fail at startup.
        var injector = Guice.createInjector(Stage.PRODUCTION, modules(config));
        injector.getInstance(LocalResourceProvisioner.class).provisionIfConfigured();
        injector.getInstance(Lifecycle.class).start();
        return injector;
    }
}
