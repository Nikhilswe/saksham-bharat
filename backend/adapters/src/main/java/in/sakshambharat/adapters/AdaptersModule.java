package in.sakshambharat.adapters;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.google.inject.AbstractModule;
import com.google.inject.Provides;
import com.google.inject.Singleton;
import com.google.inject.name.Named;
import com.google.inject.name.Names;
import in.sakshambharat.adapters.ai.AiProviders;
import in.sakshambharat.adapters.ai.MediaProcessors;
import in.sakshambharat.adapters.auth.CognitoAuthProvider;
import in.sakshambharat.adapters.auth.CognitoTokenVerifier;
import in.sakshambharat.adapters.auth.LocalAuthProvider;
import in.sakshambharat.adapters.aws.AwsClients;
import in.sakshambharat.adapters.aws.S3DataExportStore;
import in.sakshambharat.adapters.aws.S3MediaStorage;
import in.sakshambharat.adapters.aws.SnsNotificationSender;
import in.sakshambharat.adapters.aws.SqsQueues;
import in.sakshambharat.adapters.billing.Billing;
import in.sakshambharat.adapters.local.ConfiguredConsentNotices;
import in.sakshambharat.adapters.local.LogNotificationSender;
import in.sakshambharat.adapters.portal.MockPortal;
import in.sakshambharat.adapters.portal.OpsQueuePortal;
import in.sakshambharat.adapters.postgres.Database;
import in.sakshambharat.adapters.postgres.JdbiTransactions;
import in.sakshambharat.adapters.postgres.PgAuditLog;
import in.sakshambharat.adapters.postgres.PgBillingRepository;
import in.sakshambharat.adapters.postgres.PgComplaintRepository;
import in.sakshambharat.adapters.postgres.PgConsentRepository;
import in.sakshambharat.adapters.postgres.PgDepartmentRepository;
import in.sakshambharat.adapters.postgres.PgDeviceRepository;
import in.sakshambharat.adapters.postgres.PgMediaRepository;
import in.sakshambharat.adapters.postgres.PgOutbox;
import in.sakshambharat.adapters.postgres.PgUserRepository;
import in.sakshambharat.application.shared.Settings;
import in.sakshambharat.domain.port.AuditLog;
import in.sakshambharat.domain.port.AuthProvider;
import in.sakshambharat.domain.port.BillingProvider;
import in.sakshambharat.domain.port.BillingRepository;
import in.sakshambharat.domain.port.ComplaintRepository;
import in.sakshambharat.domain.port.ConsentNotices;
import in.sakshambharat.domain.port.ConsentRepository;
import in.sakshambharat.domain.port.DataExportStore;
import in.sakshambharat.domain.port.DepartmentRepository;
import in.sakshambharat.domain.port.DeviceRepository;
import in.sakshambharat.domain.port.ImageModerator;
import in.sakshambharat.domain.port.IssueDetector;
import in.sakshambharat.domain.port.LlmProvider;
import in.sakshambharat.domain.port.MediaProcessor;
import in.sakshambharat.domain.port.MediaRepository;
import in.sakshambharat.domain.port.MediaStorage;
import in.sakshambharat.domain.port.NotificationSender;
import in.sakshambharat.domain.port.Outbox;
import in.sakshambharat.domain.port.PortalAdapter;
import in.sakshambharat.domain.port.SpeechProvider;
import in.sakshambharat.domain.port.TokenVerifier;
import in.sakshambharat.domain.port.Transactions;
import in.sakshambharat.domain.port.TranslationProvider;
import in.sakshambharat.domain.port.UserRepository;
import in.sakshambharat.platform.concurrent.Executors;
import in.sakshambharat.platform.config.AppConfig;
import in.sakshambharat.platform.config.Environment;
import in.sakshambharat.platform.resilience.Resilience;
import java.time.Clock;
import java.util.List;
import java.time.Duration;
import java.util.HashMap;
import java.util.concurrent.ExecutorService;
import org.jdbi.v3.core.Jdbi;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.cognitoidentityprovider.CognitoIdentityProviderClient;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.sqs.SqsClient;

/**
 * The composition root for ports (ADR 0014, 0024): which adapter backs each port is decided here,
 * from config, so test, beta and prod run the same code and differ only in their .conf file.
 */
public final class AdaptersModule extends AbstractModule {
    private final AppConfig config;

    public AdaptersModule(AppConfig config) {
        this.config = config;
    }

    @Override
    protected void configure() {
        // Persistence: always Postgres.
        bind(Transactions.class).to(JdbiTransactions.class);
        bind(UserRepository.class).to(PgUserRepository.class);
        bind(ComplaintRepository.class).to(PgComplaintRepository.class);
        bind(MediaRepository.class).to(PgMediaRepository.class);
        bind(ConsentRepository.class).to(PgConsentRepository.class);
        bind(DepartmentRepository.class).to(PgDepartmentRepository.class);
        bind(AuditLog.class).to(PgAuditLog.class);
        bind(Outbox.class).to(PgOutbox.class);
        bind(DeviceRepository.class).to(PgDeviceRepository.class);
        bind(BillingRepository.class).to(PgBillingRepository.class);

        // Leases for work claimed with SELECT … FOR UPDATE SKIP LOCKED: long enough to finish,
        // short enough that a crashed worker's items are picked up again soon.
        var lease = max(config.tracker().every().multipliedBy(2), Duration.ofMinutes(1));
        bind(Duration.class).annotatedWith(Names.named("trackerClaimLease")).toInstance(lease);
        bind(Duration.class).annotatedWith(Names.named("dataRequestClaimLease")).toInstance(lease);
    }

    // ---- settings the use cases need ---------------------------------------------------------

    @Provides @Singleton
    Settings.Complaints complaintSettings() {
        var c = config.complaints();
        return new Settings.Complaints(c.sla(), c.followUpEvery(), c.pageSize(), c.maxPageSize());
    }

    @Provides @Singleton
    Settings.Media mediaSettings() {
        var m = config.media();
        return new Settings.Media(m.partSizeBytes(), m.uploadUrlTtl(), m.retentionAfterClose(), m.abandonedAfter());
    }

    @Provides @Singleton
    Settings.Plans plans() {
        return new Settings.Plans(config.billing().pricesInr(), config.billing().period());
    }

    @Provides @Singleton
    Settings.Cities cities() {
        return new Settings.Cities(config.complaints().cities().stream()
                .map(c -> new Settings.Cities.City(c.name(), c.south(), c.north(), c.west(), c.east())).toList());
    }

    @Provides @Singleton
    Settings.Quotas quotas() {
        return new Settings.Quotas(config.billing().quotas());
    }

    @Provides @Singleton
    Settings.Vision visionSettings() {
        var vision = config.ai().vision();
        return new Settings.Vision(vision.labels(), vision.minLabelConfidence(), vision.maxSightings());
    }

    @Provides @Singleton
    Settings.Ai aiSettings() {
        return new Settings.Ai(config.ai().promptVersion(), config.ai().lowConfidenceThreshold(),
                config.pipeline().keyframes());
    }

    // ---- infrastructure ------------------------------------------------------------------------

    @Provides @Singleton
    Database database(io.micrometer.core.instrument.MeterRegistry metrics) {
        return new Database(config.database(), metrics);
    }

    @Provides @Singleton
    Jdbi jdbi(Database database) {
        return database.jdbi();
    }

    /** Virtual threads for I/O-bound fan-out (pipeline stages, tracker, notifications). */
    @Provides @Singleton @Named("io")
    ExecutorService io() {
        return Executors.virtualThreads("io");
    }

    @Provides @Singleton
    AwsClients awsClients() {
        return new AwsClients(config.aws());
    }

    @Provides @Singleton
    S3Client s3(AwsClients clients) {
        return clients.s3();
    }

    @Provides @Singleton
    SqsClient sqs(AwsClients clients) {
        return clients.sqs();
    }

    @Provides @Singleton
    SqsQueues queues(SqsClient sqs) {
        return new SqsQueues(sqs, config.queues());
    }

    @Provides @Singleton
    MediaStorage mediaStorage(S3Client s3, AwsClients clients, Resilience resilience) {
        // SSE-KMS in AWS; emulators don't support KMS.
        var encrypt = config.env() != Environment.TEST;
        return new S3MediaStorage(s3, clients.s3Presigner(), config.media().bucket(), encrypt, resilience);
    }

    @Provides @Singleton
    DataExportStore dataExports(MediaStorage storage, ObjectMapper json) {
        return new S3DataExportStore(storage, json);
    }

    @Provides @Singleton
    ConsentNotices consentNotices() {
        return new ConfiguredConsentNotices(config.consentNotices());
    }

    // ---- auth --------------------------------------------------------------------------------

    @Provides @Singleton
    AuthProvider authProvider(Clock clock) {
        return switch (config.auth().provider()) {
            case "local", "testers" -> localAuth(clock);
            case "cognito" -> new CognitoAuthProvider(CognitoIdentityProviderClient.builder()
                    .region(Region.of(config.aws().region())).build(), config.auth(), clock);
            default -> throw unknown("auth.provider", config.auth().provider());
        };
    }

    @Provides @Singleton
    TokenVerifier tokenVerifier(AuthProvider provider) {
        if (provider instanceof LocalAuthProvider local) return local;
        var cognito = config.auth().cognito().orElseThrow();
        return new CognitoTokenVerifier(config.aws().region(), cognito.userPoolId(), cognito.clientId());
    }

    /**
     * Sign-in without SMS: {@code local} (any number) only in test; {@code testers} (a listed set of
     * numbers with a secret code) in test and beta. Never in prod.
     */
    private LocalAuthProvider localAuth(Clock clock) {
        var provider = config.auth().provider();
        var allowed = provider.equals("local") ? config.env() == Environment.TEST : config.env() != Environment.PROD;
        if (!allowed) {
            throw new IllegalStateException("auth.provider = " + provider + " is not allowed in " + config.env());
        }
        return new LocalAuthProvider(config.auth(), clock);
    }

    // ---- AI -------------------------------------------------------------------------------------

    @Provides @Singleton
    AiProviders aiProviders(ObjectMapper json, Resilience resilience, AwsClients aws) {
        return new AiProviders(config, json, resilience, aws::s3);
    }

    @Provides @Singleton @Named("video")
    List<SpeechProvider> videoSpeech(AiProviders ai) {
        return ai.speechChain(config.ai().speechVideo());
    }

    @Provides @Singleton @Named("voice")
    List<SpeechProvider> voiceSpeech(AiProviders ai) {
        return ai.speechChain(config.ai().speechVoice());
    }

    @Provides @Singleton
    TranslationProvider translation(AiProviders ai) {
        return ai.translation();
    }

    @Provides @Singleton
    LlmProvider llm(AiProviders ai) {
        return ai.llm();
    }

    @Provides @Singleton
    ImageModerator moderator(AiProviders ai) {
        return ai.moderator();
    }

    @Provides @Singleton
    IssueDetector detector(AiProviders ai) {
        return ai.detector();
    }

    @Provides @Singleton
    MediaProcessor mediaProcessor() {
        return switch (config.pipeline().mediaProcessor()) {
            // Decoding gets half the message's visibility window, leaving the rest for AI calls.
            case "ffmpeg" -> new MediaProcessors.Ffmpeg(config.queues().visibilityTimeout().dividedBy(2));
            case "passthrough" -> new MediaProcessors.Passthrough();
            default -> throw unknown("pipeline.mediaProcessor", config.pipeline().mediaProcessor());
        };
    }

    // ---- portals, notifications, billing ------------------------------------------------------

    @Provides @Singleton
    PortalAdapter portal(Clock clock) {
        return switch (config.filing().portal()) {
            case "mock" -> new MockPortal(clock, config.filing().mockAssignAfter(), config.filing().mockResolveAfter());
            case "ops" -> new OpsQueuePortal();
            default -> throw unknown("filing.portal", config.filing().portal());
        };
    }

    @Provides @Singleton
    NotificationSender notifications(AwsClients clients, ObjectMapper json, Resilience resilience) {
        var n = config.notifications();
        return switch (n.sender()) {
            case "log" -> new LogNotificationSender();
            case "sns" -> {
                var arns = new HashMap<String, String>();
                n.iosPlatformArn().ifPresent(a -> arns.put("ios", a));
                n.androidPlatformArn().ifPresent(a -> arns.put("android", a));
                yield new SnsNotificationSender(clients.sns(), arns, json, resilience);
            }
            default -> throw unknown("notifications.sender", n.sender());
        };
    }

    @Provides @Singleton
    BillingProvider billing(ObjectMapper json) {
        return switch (config.billing().provider()) {
            case "mock" -> new Billing.Mock(json);
            // Razorpay webhooks are verified, but its checkout isn't built: fail at startup, not at "Buy".
            case "razorpay" -> throw new IllegalStateException(
                    "Razorpay checkout is not built yet (ADR 0020); use saksham.billing.provider = mock");
            default -> throw unknown("billing.provider", config.billing().provider());
        };
    }

    private static IllegalStateException unknown(String key, String value) {
        return new IllegalStateException("Unknown " + key + ": " + value);
    }

    private static Duration max(Duration a, Duration b) {
        return a.compareTo(b) >= 0 ? a : b;
    }
}
