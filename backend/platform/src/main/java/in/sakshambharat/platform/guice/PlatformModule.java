package in.sakshambharat.platform.guice;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.google.inject.AbstractModule;
import com.google.inject.Provides;
import com.google.inject.Singleton;
import com.google.inject.multibindings.Multibinder;
import in.sakshambharat.platform.concurrent.ManagedService;
import in.sakshambharat.platform.concurrent.MicrosecondClock;
import in.sakshambharat.platform.config.AppConfig;
import in.sakshambharat.platform.json.Json;
import java.time.Clock;
import java.util.UUID;
import java.util.function.Supplier;

/** Bindings every process needs: config, clock, IDs, JSON and the set of managed services. */
public final class PlatformModule extends AbstractModule {
    private final AppConfig config;

    public PlatformModule(AppConfig config) {
        this.config = config;
    }

    @Override
    protected void configure() {
        bind(AppConfig.class).toInstance(config);
        // Microsecond precision, matching Postgres, so stored timestamps compare exactly.
        bind(Clock.class).toInstance(MicrosecondClock.systemUtc());
        // Modules add their services to this set; Lifecycle starts them all.
        Multibinder.newSetBinder(binder(), ManagedService.class);
    }

    @Provides
    @Singleton
    ObjectMapper objectMapper() {
        return Json.newMapper();
    }

    @Provides
    Supplier<UUID> idGenerator() {
        return UUID::randomUUID;
    }
}
