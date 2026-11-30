package in.sakshambharat.worker;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.google.inject.AbstractModule;
import com.google.inject.Provides;
import com.google.inject.Singleton;
import com.google.inject.multibindings.ProvidesIntoSet;
import in.sakshambharat.adapters.aws.SqsQueues;
import in.sakshambharat.adapters.messaging.EventCodec;
import in.sakshambharat.application.filing.FileComplaint;
import in.sakshambharat.application.notify.NotifyCitizen;
import in.sakshambharat.application.pipeline.DraftComplaint;
import in.sakshambharat.domain.event.DomainEvent;
import in.sakshambharat.domain.shared.Ids.MediaId;
import in.sakshambharat.platform.concurrent.ManagedService;
import in.sakshambharat.platform.config.AppConfig;
import io.micrometer.core.instrument.MeterRegistry;
import java.util.UUID;

/** The worker process: outbox dispatch, one consumer per queue, and scheduled jobs. */
public final class WorkerModule extends AbstractModule {
    @Override
    protected void configure() {
        var services = com.google.inject.multibindings.Multibinder.newSetBinder(binder(), ManagedService.class);
        services.addBinding().to(OutboxDispatcher.class);
        services.addBinding().to(ScheduledJobs.class);
    }

    @Provides @Singleton
    EventCodec codec(ObjectMapper json) {
        return new EventCodec(json);
    }

    @ProvidesIntoSet @Singleton
    ManagedService pipelineConsumer(SqsQueues queues, EventCodec codec, DraftComplaint pipeline, AppConfig config,
            MeterRegistry metrics) {
        return new QueueConsumer(DomainEvent.Topic.PIPELINE, queues, codec, event -> {
            var draft = (DomainEvent.DraftRequested) event;
            pipeline.execute(draft.complaintId(), draft.extraAudioMediaId().map(MediaId::of), correlation());
        }, config.pipeline().concurrency(), config.shutdownGrace(), metrics);
    }

    @ProvidesIntoSet @Singleton
    ManagedService filingConsumer(SqsQueues queues, EventCodec codec, FileComplaint filing, AppConfig config,
            MeterRegistry metrics) {
        return new QueueConsumer(DomainEvent.Topic.FILING, queues, codec,
                event -> filing.execute(event.complaintId(), correlation()),
                config.filing().concurrency(), config.shutdownGrace(), metrics);
    }

    @ProvidesIntoSet @Singleton
    ManagedService notificationConsumer(SqsQueues queues, EventCodec codec, NotifyCitizen notify, AppConfig config,
            MeterRegistry metrics) {
        return new QueueConsumer(DomainEvent.Topic.NOTIFICATIONS, queues, codec, event -> {
            var changed = (DomainEvent.StatusChanged) event;
            notify.execute(changed.complaintId(), changed.owner(), changed.status());
        }, config.filing().concurrency(), config.shutdownGrace(), metrics);
    }

    private static String correlation() {
        var id = org.slf4j.MDC.get("correlationId");
        return id != null ? id : UUID.randomUUID().toString();
    }
}
