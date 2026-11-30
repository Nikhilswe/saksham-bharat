package in.sakshambharat.worker;

import com.google.inject.Guice;
import com.google.inject.Injector;
import com.google.inject.Module;
import com.google.inject.Stage;
import in.sakshambharat.adapters.AdaptersModule;
import in.sakshambharat.adapters.aws.LocalResourceProvisioner;
import in.sakshambharat.adapters.metrics.MetricsModule;
import in.sakshambharat.platform.concurrent.Lifecycle;
import in.sakshambharat.platform.config.AppConfig;
import in.sakshambharat.platform.config.ConfigLoader;
import in.sakshambharat.platform.guice.PlatformModule;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** Starts the Saksham worker. Environment from {@code SAKSHAM_ENV} (test | beta | prod). */
public final class WorkerMain {
    private static final Logger log = LoggerFactory.getLogger(WorkerMain.class);

    private WorkerMain() {}

    public static void main(String[] args) throws InterruptedException {
        var config = ConfigLoader.load();
        var injector = boot(config);
        log.info("Saksham worker ({}) running", config.env());
        injector.getInstance(Lifecycle.class).awaitShutdown();
    }

    /** Everything the worker is built from; the wiring test checks the same list. */
    public static List<Module> modules(AppConfig config) {
        return List.of(new PlatformModule(config), new AdaptersModule(config), new MetricsModule(config, "worker"),
                new WorkerModule());
    }

    public static Injector boot(AppConfig config) {
        var injector = Guice.createInjector(Stage.PRODUCTION, modules(config));
        injector.getInstance(LocalResourceProvisioner.class).provisionIfConfigured();
        injector.getInstance(Lifecycle.class).start();
        return injector;
    }
}
