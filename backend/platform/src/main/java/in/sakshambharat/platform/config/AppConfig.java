package in.sakshambharat.platform.config;

import com.typesafe.config.Config;
import in.sakshambharat.domain.billing.Entitlement;
import in.sakshambharat.domain.complaint.Category;
import in.sakshambharat.domain.complaint.Priority;
import in.sakshambharat.domain.consent.ConsentPurpose;
import in.sakshambharat.domain.shared.WireEnum;
import java.net.URI;
import java.time.Duration;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * The typed view of the {@code saksham} config tree. One record per section; each section binds
 * itself from its own sub-tree, so adding a key touches exactly one place. Optional values are
 * {@link Optional}; required values throw if absent.
 */
public record AppConfig(
        Environment env,
        Http http,
        Database database,
        Aws aws,
        Media media,
        Queues queues,
        Auth auth,
        Map<ConsentPurpose, String> consentNotices,
        Complaints complaints,
        Duration idempotencyTtl,
        Ai ai,
        Pipeline pipeline,
        Filing filing,
        Schedule tracker,
        Schedule outbox,
        Notifications notifications,
        Billing billing,
        AuditExport auditExport,
        Resilience resilience,
        MetricsConfig metrics,
        Duration shutdownGrace) {

    public static AppConfig bind(Config c) {
        return new AppConfig(
                Environment.fromEnv(c.getString("env")),
                Http.bind(new Section(c, "http")),
                Database.bind(new Section(c, "database")),
                Aws.bind(new Section(c, "aws")),
                Media.bind(new Section(c, "media")),
                Queues.bind(new Section(c, "queues")),
                Auth.bind(new Section(c, "auth")),
                byPurpose(new Section(c, "consent.notices")),
                Complaints.bind(new Section(c, "complaints")),
                c.getDuration("idempotency.ttl"),
                Ai.bind(new Section(c, "ai")),
                Pipeline.bind(new Section(c, "pipeline")),
                Filing.bind(new Section(c, "filing")),
                Schedule.bind(new Section(c, "tracker")),
                Schedule.bind(new Section(c, "outbox")),
                Notifications.bind(new Section(c, "notifications")),
                Billing.bind(new Section(c, "billing")),
                AuditExport.bind(new Section(c, "audit.export")),
                Resilience.bind(new Section(c, "resilience")),
                MetricsConfig.bind(new Section(c, "metrics")),
                c.getDuration("shutdown.gracePeriod"));
    }

    // ---- sections ---------------------------------------------------------------------------

    public record Http(int port, boolean exposeDocs, long maxRequestBytes) {
        static Http bind(Section c) {
            return new Http(c.getInt("port"), c.getBoolean("exposeDocs"), c.getBytes("maxRequestBytes"));
        }
    }

    public record Database(String url, String user, String password, int maxPoolSize, boolean migrateOnStart) {
        static Database bind(Section c) {
            return new Database(c.getString("url"), c.getString("user"), required(c, "password"),
                    c.getInt("maxPoolSize"), c.getBoolean("migrateOnStart"));
        }

        @Override
        public String toString() {
            return "Database[url=" + url + ", user=" + user + ", password=***]";
        }
    }

    /**
     * {@code s3PublicEndpoint}: where clients reach S3 when that differs from the backend's own
     * endpoint (Docker Compose: the browser uses localhost:8333, the backend s3:8333). Upload URLs
     * are signed for it. Empty in AWS.
     */
    public record Aws(String region, Optional<URI> s3Endpoint, Optional<URI> sqsEndpoint, Optional<URI> snsEndpoint,
            boolean s3PathStyle, Optional<URI> s3PublicEndpoint) {
        static Aws bind(Section c) {
            return new Aws(c.getString("region"), uri(c, "endpoints.s3"), uri(c, "endpoints.sqs"),
                    uri(c, "endpoints.sns"), c.getBoolean("s3PathStyle"), uri(c, "endpoints.s3Public"));
        }
    }

    public record Media(String bucket, long partSizeBytes, Duration uploadUrlTtl, Duration retentionAfterClose,
            Duration abandonedAfter, Schedule purge) {
        static Media bind(Section c) {
            return new Media(required(c, "bucket"), c.getBytes("partSizeBytes"), c.getDuration("uploadUrlTtl"),
                    c.getDuration("retentionAfterClose"), c.getDuration("abandonedAfter"),
                    new Schedule(c.getDuration("purge.every"), positive(c, "purge.batchSize")));
        }
    }

    public record Queues(String pipeline, String filing, String notifications, Duration visibilityTimeout,
            Duration waitTime, boolean provisionLocalResources) {
        static Queues bind(Section c) {
            return new Queues(required(c, "pipeline"), required(c, "filing"), required(c, "notifications"),
                    c.getDuration("visibilityTimeout"), c.getDuration("waitTime"),
                    c.getBoolean("provisionLocalResources"));
        }
    }

    public record Auth(String provider, Optional<Local> local, Optional<Cognito> cognito, int otpLength,
            Duration otpResendAfter) {

        /** {@code allowedPhones}: E.164 numbers that may sign in; empty means any (test only). */
        public record Local(String otpCode, String tokenSecret, String issuer, Duration accessTokenTtl,
                Duration refreshTokenTtl, Set<String> allowedPhones) {
            public Local {
                allowedPhones = Set.copyOf(allowedPhones);
            }

            @Override
            public String toString() {
                return "Local[issuer=" + issuer + ", secrets=***]";
            }
        }

        public record Cognito(String userPoolId, String clientId) {}

        static Auth bind(Section c) {
            var provider = c.getString("provider");
            Optional<Local> local = Optional.empty();
            Optional<Cognito> cognito = Optional.empty();
            switch (provider) {
                case "local", "testers" -> {
                    var l = c.sub("local");
                    var secret = required(l, "tokenSecret");
                    if (secret.length() < 32) {
                        throw new IllegalStateException("auth.local.tokenSecret must be at least 32 characters");
                    }
                    var phones = l.has("allowedPhones") ? java.util.Arrays.stream(l.getString("allowedPhones").split(","))
                            .map(String::strip).filter(s -> !s.isEmpty()).collect(java.util.stream.Collectors.toSet())
                            : Set.<String>of();
                    if (provider.equals("testers") && phones.isEmpty()) {
                        throw new IllegalStateException("auth.local.allowedPhones is required for the testers provider");
                    }
                    var code = required(l, "otpCode");
                    if (provider.equals("testers") && !code.matches("\\d{6}")) {
                        throw new IllegalStateException("auth.local.otpCode must be 6 digits");
                    }
                    local = Optional.of(new Local(code, secret, l.getString("issuer"),
                            l.getDuration("accessTokenTtl"), l.getDuration("refreshTokenTtl"), phones));
                }
                case "cognito" -> {
                    var g = c.sub("cognito");
                    cognito = Optional.of(new Cognito(required(g, "userPoolId"), required(g, "clientId")));
                }
                default -> throw new IllegalStateException(
                        "auth.provider must be local, testers or cognito, got " + provider);
            }
            return new Auth(provider, local, cognito, c.getInt("otpLength"), c.getDuration("otpResendAfter"));
        }
    }

    /** {@code cities}: approximate bounds used to place a report that arrives without a city. */
    public record Complaints(Map<Priority, Duration> sla, Duration followUpEvery, int pageSize, int maxPageSize,
            List<CityBounds> cities) {
        public record CityBounds(String name, double south, double north, double west, double east) {}

        public Complaints {
            sla = Map.copyOf(sla);
            cities = List.copyOf(cities);
        }

        static Complaints bind(Section c) {
            Map<Priority, Duration> sla = new EnumMap<>(Priority.class);
            for (var p : Priority.values()) sla.put(p, c.getDuration("sla." + p.wire()));
            var cities = c.getConfigList("cities").stream().map(city -> {
                var b = new CityBounds(city.getString("name"), city.getDouble("south"), city.getDouble("north"),
                        city.getDouble("west"), city.getDouble("east"));
                if (b.south() >= b.north() || b.west() >= b.east()) {
                    throw new IllegalStateException("saksham." + c.key("cities") + ": bad bounds for " + b.name());
                }
                return b;
            }).toList();
            return new Complaints(sla, c.getDuration("followUpEvery"), c.getInt("pageSize"), c.getInt("maxPageSize"),
                    cities);
        }
    }

    public record Ai(List<String> speechVideo, List<String> speechVoice, String translationProvider,
            String llmProvider, String moderationProvider, String detectionProvider, String promptVersion,
            Optional<String> bedrockModelId, Sarvam sarvam, Bhashini bhashini, WisprFlow wisprFlow, Vision vision,
            double lowConfidenceThreshold) {

        static final Set<String> SPEECH = Set.of("mock", "sarvam", "bhashini", "wisprflow", "transcribe", "none");
        static final Set<String> VISION = Set.of("mock", "rekognition");

        public Ai {
            speechVideo = List.copyOf(speechVideo);
            speechVoice = List.copyOf(speechVoice);
        }

        public record Sarvam(URI baseUrl, Optional<String> apiKey, String sttModel) {
            @Override
            public String toString() {
                return "Sarvam[baseUrl=" + baseUrl + ", apiKey=***]";
            }
        }

        public record Bhashini(Optional<URI> computeUrl, Optional<String> apiKey, Optional<String> asrServiceId) {
            @Override
            public String toString() {
                return "Bhashini[computeUrl=" + computeUrl + ", apiKey=***]";
            }
        }

        public record WisprFlow(URI baseUrl, Optional<String> apiKey) {
            @Override
            public String toString() {
                return "WisprFlow[baseUrl=" + baseUrl + ", apiKey=***]";
            }
        }

        /** {@code labels}: detector label → complaint category (e.g. "Pothole" → roads). */
        public record Vision(double moderationMinConfidence, double minLabelConfidence, int maxLabels,
                int maxSightings, Map<String, Category> labels) {
            public Vision {
                labels = Map.copyOf(labels);
            }
        }

        static Ai bind(Section c) {
            var labels = new java.util.LinkedHashMap<String, Category>();
            c.getConfig("vision.labels").root().forEach((label, value) -> {
                var category = String.valueOf(value.unwrapped());
                try {
                    labels.put(label, WireEnum.fromWire(Category.class, category));
                } catch (IllegalArgumentException e) {
                    throw new IllegalStateException("saksham." + c.key("vision.labels") + ": '" + label
                            + "' maps to unknown category '" + category + "'", e);
                }
            });
            return new Ai(chain(c, "speech.video"), chain(c, "speech.voice"),
                    c.getString("translation.provider"), c.getString("llm.provider"),
                    oneOf(c, "vision.moderation", VISION), oneOf(c, "vision.detection", VISION),
                    c.getString("llm.promptVersion"), optional(c, "llm.bedrock.modelId"),
                    new Sarvam(URI.create(c.getString("sarvam.baseUrl")), optional(c, "sarvam.apiKey"),
                            c.getString("sarvam.sttModel")),
                    new Bhashini(uri(c, "bhashini.computeUrl"), optional(c, "bhashini.apiKey"),
                            optional(c, "bhashini.asrServiceId")),
                    new WisprFlow(URI.create(c.getString("wisprflow.baseUrl")), optional(c, "wisprflow.apiKey")),
                    new Vision(fraction(c, "vision.moderationMinConfidence"), fraction(c, "vision.minLabelConfidence"),
                            positive(c, "vision.maxLabels"), positive(c, "vision.maxSightings"), labels),
                    c.getDouble("lowConfidenceThreshold"));
        }

        /** A comma-separated provider chain, e.g. "sarvam,wisprflow". */
        private static List<String> chain(Section c, String name) {
            var chain = java.util.Arrays.stream(c.getString(name).split(",")).map(String::strip)
                    .filter(s -> !s.isEmpty()).toList();
            if (chain.isEmpty()) throw new IllegalStateException("saksham." + c.key(name) + " needs at least one provider");
            for (var provider : chain) {
                if (!SPEECH.contains(provider)) {
                    throw new IllegalStateException("saksham." + c.key(name) + ": unknown speech provider '" + provider
                            + "' (one of " + new java.util.TreeSet<>(SPEECH) + ")");
                }
            }
            return chain;
        }

        private static String oneOf(Section c, String name, Set<String> allowed) {
            var value = c.getString(name);
            if (!allowed.contains(value)) {
                throw new IllegalStateException("saksham." + c.key(name) + " must be one of " + new java.util.TreeSet<>(allowed));
            }
            return value;
        }

        private static double fraction(Section c, String name) {
            var value = c.getDouble(name);
            if (value < 0 || value > 1) throw new IllegalStateException("saksham." + c.key(name) + " must be in [0, 1]");
            return value;
        }
    }

    public record Pipeline(int concurrency, int keyframes, String mediaProcessor) {
        static Pipeline bind(Section c) {
            return new Pipeline(positive(c, "concurrency"), positive(c, "keyframes"), c.getString("mediaProcessor"));
        }
    }

    public record Filing(String portal, int concurrency, Duration mockAssignAfter, Duration mockResolveAfter) {
        static Filing bind(Section c) {
            return new Filing(c.getString("portal"), positive(c, "concurrency"),
                    c.getDuration("mock.assignAfter"), c.getDuration("mock.resolveAfter"));
        }
    }

    /** A periodic job: how often, and how many items per run. */
    public record Schedule(Duration every, int batchSize) {
        static Schedule bind(Section c) {
            return new Schedule(c.getDuration("pollEvery"), positive(c, "batchSize"));
        }
    }

    public record Notifications(String sender, Optional<String> iosPlatformArn, Optional<String> androidPlatformArn) {
        static Notifications bind(Section c) {
            return new Notifications(c.getString("sender"), optional(c, "sns.iosPlatformArn"),
                    optional(c, "sns.androidPlatformArn"));
        }
    }

    public record Billing(String provider, Optional<String> razorpayWebhookSecret, Map<Entitlement, Integer> quotas,
            Map<Entitlement, Long> pricesInr, Duration period) {
        public Billing {
            quotas = Map.copyOf(quotas);
            pricesInr = Map.copyOf(pricesInr);
        }

        static Billing bind(Section c) {
            Map<Entitlement, Integer> quotas = new EnumMap<>(Entitlement.class);
            for (var e : Entitlement.values()) quotas.put(e, c.getInt("quotas." + e.wire()));
            var provider = c.getString("provider");
            var secret = optional(c, "razorpay.webhookSecret");
            if (provider.equals("razorpay") && secret.isEmpty()) {
                throw new IllegalStateException("billing.razorpay.webhookSecret is required for the razorpay provider");
            }
            Map<Entitlement, Long> prices = new EnumMap<>(Entitlement.class);
            for (var e : Entitlement.values()) {
                if (e == Entitlement.FREE) continue;
                var price = c.getInt("prices." + e.wire());
                if (price <= 0) throw new IllegalStateException("saksham." + c.key("prices." + e.wire()) + " must be positive");
                prices.put(e, (long) price);
            }
            return new Billing(provider, secret, quotas, prices, c.getDuration("period"));
        }

        @Override
        public String toString() {
            return "Billing[provider=" + provider + ", quotas=" + quotas + ", prices=" + pricesInr + ", webhookSecret=***]";
        }
    }

    public record AuditExport(boolean enabled, Duration every, Optional<String> bucket, int batchSize) {
        static AuditExport bind(Section c) {
            var enabled = c.getBoolean("enabled");
            var bucket = optional(c, "bucket");
            if (enabled && bucket.isEmpty()) throw new IllegalStateException("audit.export.bucket is required when enabled");
            return new AuditExport(enabled, c.getDuration("every"), bucket, positive(c, "batchSize"));
        }
    }

    public record Resilience(Duration timeout, int maxAttempts, Duration initialBackoff, int failureRatePercent,
            int slidingWindowSize, Duration openFor) {
        static Resilience bind(Section c) {
            return new Resilience(c.getDuration("timeout"), positive(c, "retry.maxAttempts"),
                    c.getDuration("retry.initialBackoff"), positive(c, "circuitBreaker.failureRatePercent"),
                    positive(c, "circuitBreaker.slidingWindowSize"), c.getDuration("circuitBreaker.openFor"));
        }
    }

    public record MetricsConfig(String registry, String namespace, Duration step, int prometheusPort) {
        static MetricsConfig bind(Section c) {
            var registry = c.getString("registry");
            if (!registry.equals("prometheus") && !registry.equals("cloudwatch")) {
                throw new IllegalStateException("saksham.metrics.registry must be prometheus or cloudwatch");
            }
            return new MetricsConfig(registry, c.getString("namespace"), c.getDuration("step"),
                    positive(c, "prometheusPort"));
        }
    }

    // ---- binding helpers --------------------------------------------------------------------

    /**
     * A config section that remembers its full path, so every error names the exact key
     * (e.g. {@code pipeline.concurrency}, not just {@code concurrency}).
     */
    record Section(Config root, String path) {
        Section sub(String child) {
            return new Section(root, path + "." + child);
        }

        String key(String name) {
            return path + "." + name;
        }

        boolean has(String name) {
            return root.hasPath(key(name));
        }

        String getString(String name) { return root.getString(key(name)); }
        int getInt(String name) { return root.getInt(key(name)); }
        double getDouble(String name) { return root.getDouble(key(name)); }
        boolean getBoolean(String name) { return root.getBoolean(key(name)); }
        long getBytes(String name) { return root.getBytes(key(name)); }
        Duration getDuration(String name) { return root.getDuration(key(name)); }
        Config getConfig(String name) { return root.getConfig(key(name)); }
        List<? extends Config> getConfigList(String name) { return root.getConfigList(key(name)); }
    }

    private static Map<ConsentPurpose, String> byPurpose(Section c) {
        Map<ConsentPurpose, String> notices = new EnumMap<>(ConsentPurpose.class);
        for (var p : ConsentPurpose.values()) notices.put(p, c.getString(p.wire()));
        return notices;
    }

    private static String required(Section c, String name) {
        if (!c.has(name) || c.getString(name).isBlank()) {
            throw new IllegalStateException("Missing required config value: saksham." + c.key(name));
        }
        return c.getString(name);
    }

    private static Optional<String> optional(Section c, String name) {
        return c.has(name) && !c.getString(name).isBlank() ? Optional.of(c.getString(name)) : Optional.empty();
    }

    private static Optional<URI> uri(Section c, String name) {
        return optional(c, name).map(URI::create);
    }

    private static int positive(Section c, String name) {
        var value = c.getInt(name);
        if (value < 1) throw new IllegalStateException("saksham." + c.key(name) + " must be >= 1, got " + value);
        return value;
    }
}
