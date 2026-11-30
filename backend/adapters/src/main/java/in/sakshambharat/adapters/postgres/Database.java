package in.sakshambharat.adapters.postgres;

import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import in.sakshambharat.platform.config.AppConfig;
import org.flywaydb.core.Flyway;
import org.jdbi.v3.core.Jdbi;
import org.jdbi.v3.postgres.PostgresPlugin;

/** Connection pool, migrations and the JDBI entry point (ADR 0015, 0024). */
public final class Database implements AutoCloseable {
    private final HikariDataSource dataSource;
    private final Jdbi jdbi;

    public Database(AppConfig.Database config) {
        this(config, null);
    }

    /** With a registry, the pool reports connections in use, waiting threads and timeouts. */
    public Database(AppConfig.Database config, io.micrometer.core.instrument.MeterRegistry metrics) {
        var hikari = new HikariConfig();
        hikari.setJdbcUrl(config.url());
        hikari.setUsername(config.user());
        hikari.setPassword(config.password());
        hikari.setMaximumPoolSize(config.maxPoolSize());
        hikari.setPoolName("saksham-db");
        if (metrics != null) {
            hikari.setMetricsTrackerFactory(new com.zaxxer.hikari.metrics.micrometer.MicrometerMetricsTrackerFactory(metrics));
        }
        this.dataSource = new HikariDataSource(hikari);
        if (config.migrateOnStart()) migrate();
        this.jdbi = Jdbi.create(dataSource).installPlugin(new PostgresPlugin());
    }

    /** Applies pending migrations. Flyway takes a database lock, so concurrent starts are safe. */
    public void migrate() {
        Flyway.configure().dataSource(dataSource).locations("classpath:db/migration").load().migrate();
    }

    public Jdbi jdbi() {
        return jdbi;
    }

    public void ping() {
        jdbi.useHandle(h -> h.execute("select 1"));
    }

    @Override
    public void close() {
        dataSource.close();
    }
}
