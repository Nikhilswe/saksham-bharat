package in.sakshambharat.worker;

import com.google.inject.Inject;
import com.google.inject.Singleton;
import in.sakshambharat.adapters.postgres.AuditExporter;
import in.sakshambharat.adapters.postgres.PgIdempotencyStore;
import in.sakshambharat.application.consent.ProcessDataRequests;
import in.sakshambharat.application.filing.TrackComplaints;
import in.sakshambharat.application.media.PurgeMedia;
import in.sakshambharat.platform.concurrent.Executors;
import in.sakshambharat.platform.concurrent.ManagedService;
import in.sakshambharat.platform.config.AppConfig;
import java.time.Duration;
import java.util.UUID;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;

/**
 * Periodic jobs on a small scheduled pool: the tracker (portal status, follow-ups, SLA escalation),
 * DPDP data requests, media retention, idempotency-key clean-up and the audit export. Each run is isolated: a
 * failing run is logged and the job continues on its schedule.
 */
@Singleton
public final class ScheduledJobs implements ManagedService {
    private static final Logger log = LoggerFactory.getLogger(ScheduledJobs.class);
    private static final Duration HOUSEKEEPING_EVERY = Duration.ofHours(1);

    private final TrackComplaints tracker;
    private final ProcessDataRequests dataRequests;
    private final PurgeMedia purgeMedia;
    private final PgIdempotencyStore idempotency;
    private final AuditExporter auditExporter;
    private final AppConfig config;
    private ScheduledExecutorService scheduler;

    @Inject
    ScheduledJobs(TrackComplaints tracker, ProcessDataRequests dataRequests, PurgeMedia purgeMedia,
            PgIdempotencyStore idempotency, AuditExporter auditExporter, AppConfig config) {
        this.tracker = tracker;
        this.dataRequests = dataRequests;
        this.purgeMedia = purgeMedia;
        this.idempotency = idempotency;
        this.auditExporter = auditExporter;
        this.config = config;
    }

    @Override
    public String name() {
        return "scheduled-jobs";
    }

    @Override
    public void start() {
        scheduler = Executors.scheduled("jobs", 2);
        var tracking = config.tracker();
        schedule("tracker", tracking.every(), () -> tracker.execute(tracking.batchSize(), correlationId()));
        schedule("data-requests", tracking.every(), () -> dataRequests.execute(tracking.batchSize(), correlationId()));
        var purge = config.media().purge();
        schedule("media-retention", purge.every(), () -> purgeMedia.expired(purge.batchSize(), correlationId()));
        schedule("idempotency-purge", HOUSEKEEPING_EVERY, idempotency::purgeExpired);
        if (config.auditExport().enabled()) schedule("audit-export", config.auditExport().every(), auditExporter::exportNextBatch);
    }

    private void schedule(String job, Duration every, Supplier<?> work) {
        scheduler.scheduleWithFixedDelay(() -> {
            MDC.put("job", job);
            try {
                var result = work.get();
                log.debug("{} finished: {}", job, result);
            } catch (RuntimeException e) {
                log.error("{} failed; next run on schedule", job, e);
            } finally {
                MDC.remove("job");
            }
        }, every.toMillis(), every.toMillis(), TimeUnit.MILLISECONDS);
    }

    private static String correlationId() {
        return "job-" + UUID.randomUUID();
    }

    @Override
    public void stop() {
        if (scheduler != null) Executors.shutdown(scheduler, config.shutdownGrace());
    }
}
