package in.sakshambharat.infra;

import com.typesafe.config.Config;
import com.typesafe.config.ConfigFactory;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Pattern;
import software.amazon.awscdk.services.logs.RetentionDays;

/**
 * One environment's infrastructure settings, bound from {@code infra.conf} and validated before
 * any resource is defined. Every problem is reported at once, so a misconfigured synth fails with
 * the full list instead of one value at a time.
 */
public record Deployment(
        String name,
        String account,
        String region,
        String repoRoot,
        Images images,
        Network network,
        Database database,
        Services services,
        Edge edge,
        Storage storage,
        Queues queues,
        App app,
        Alarms alarms,
        Dr dr) {

    public static final Set<String> TARGETS = Set.of("beta", "prod");
    private static final Pattern ACCOUNT_ID = Pattern.compile("\\d{12}");

    /** Prebuilt image URIs; when empty, the images are built from {@code repoRoot}. */
    public record Images(Optional<String> api, Optional<String> worker) {}

    public record Network(int maxAzs, int natGateways) {}

    /** {@code kind}: instance (one small RDS instance) | aurora (Serverless v2). */
    public record Database(String kind, String instanceClass, double minCapacity, double maxCapacity, int readers,
            int backupRetentionDays, boolean deletionProtection) {}

    public record Task(int cpu, int memoryMiB, int minTasks, int maxTasks) {}

    public record Services(Task api, Task worker, int workerBacklogPerTask, RetentionDays logRetention) {}

    /** {@code waf}: AWS WAF on the load balancer (about $8/month plus requests; off in beta). */
    public record Edge(Optional<String> certificateArn, int rateLimitPer5Minutes, boolean waf) {}

    public record Storage(String auditLockMode, int auditRetentionDays, int accessLogRetentionDays) {}

    public record Queues(int visibilityTimeoutSeconds, int maxReceiveCount) {}

    /** Provider names as the app reads them; speech chains are comma-separated, in order. */
    public record Ai(String speechVideo, String speechVoice, String translation, String llm, String moderation,
            String detection, Optional<String> bedrockModelId, Optional<String> bhashiniComputeUrl,
            Optional<String> bhashiniAsrServiceId) {

        /** Whether any stage uses the given provider (e.g. "sarvam"), so its key or access must be supplied. */
        public boolean uses(String provider) {
            var named = new java.util.ArrayList<String>();
            for (var chain : List.of(speechVideo, speechVoice)) {
                for (var name : chain.split(",")) named.add(name.strip());
            }
            named.addAll(List.of(translation, llm, moderation, detection));
            return named.contains(provider);
        }
    }

    public record Notifications(Optional<String> iosPlatformArn, Optional<String> androidPlatformArn) {}

    /** {@code provider}: cognito (SMS OTP) | testers (listed numbers, secret code; never prod). */
    public record Auth(String provider, String testerPhones) {}

    public record App(Ai ai, Notifications notifications, Auth auth) {}

    public record Alarms(Optional<String> email, double apiP95Seconds, double draftReadyP95Seconds,
            double api5xxPercent, int outboxOldestAgeSeconds, int hallucinationsPerHour, int aiFailuresPerHour,
            int speechFallbacksPerHour, int rejectedOutputsPerHour) {}

    public record Dr(boolean enabled, String region) {}

    /**
     * Environment variables that override an environment's values (e.g. SAKSHAM_AI_LLM=mock),
     * applied after infra.conf so they win for beta and prod alike.
     */
    static final Map<String, String> ENV_OVERRIDES = Map.ofEntries(
            Map.entry("SAKSHAM_AI_SPEECH_VIDEO", "app.ai.speechVideo"),
            Map.entry("SAKSHAM_AI_SPEECH_VOICE", "app.ai.speechVoice"),
            Map.entry("SAKSHAM_AI_TRANSLATION", "app.ai.translation"),
            Map.entry("SAKSHAM_AI_LLM", "app.ai.llm"),
            Map.entry("SAKSHAM_AI_MODERATION", "app.ai.moderation"),
            Map.entry("SAKSHAM_AI_DETECTION", "app.ai.detection"),
            Map.entry("SAKSHAM_BEDROCK_MODEL_ID", "app.ai.bedrockModelId"),
            Map.entry("SAKSHAM_TESTER_PHONES", "app.auth.testerPhones"),
            Map.entry("SAKSHAM_API_IMAGE", "images.api"),
            Map.entry("SAKSHAM_WORKER_IMAGE", "images.worker"));

    /** Loads {@code infra.conf} from the classpath for {@code target} (beta | prod). */
    public static Deployment load(String target) {
        var root = ConfigFactory.parseResources("infra.conf").resolve();
        if (target != null && root.hasPath(target)) {
            for (var e : ENV_OVERRIDES.entrySet()) {
                var value = System.getenv(e.getKey());
                if (value != null && !value.isBlank()) {
                    root = root.withValue(target + "." + e.getValue(), com.typesafe.config.ConfigValueFactory.fromAnyRef(value));
                }
            }
        }
        return load(target, root);
    }

    static Deployment load(String target, Config root) {
        if (target == null || !TARGETS.contains(target)) {
            throw new IllegalArgumentException("Choose an environment: cdk synth -c env=beta|prod (got " + target + ")");
        }
        var c = new Reader(root.getConfig(target), target);
        var deployment = new Deployment(
                c.string("name"),
                c.required("account", "set SAKSHAM_" + target.toUpperCase(java.util.Locale.ROOT) + "_ACCOUNT_ID"),
                c.string("region"),
                c.string("repoRoot"),
                new Images(c.optional("images.api"), c.optional("images.worker")),
                new Network(c.integer("network.maxAzs"), c.integer("network.natGateways")),
                new Database(c.oneOf("database.kind", Set.of("instance", "aurora")), c.string("database.instanceClass"),
                        c.number("database.minCapacity"), c.number("database.maxCapacity"),
                        c.integer("database.readers"), c.integer("database.backupRetentionDays"),
                        c.bool("database.deletionProtection")),
                new Services(c.task("services.api"), c.task("services.worker"),
                        c.integer("services.workerBacklogPerTask"),
                        RetentionDays.valueOf(c.string("services.logRetention"))),
                new Edge(c.optional("edge.certificateArn"), c.integer("edge.rateLimitPer5Minutes"), c.bool("edge.waf")),
                new Storage(c.oneOf("storage.auditLockMode", Set.of("GOVERNANCE", "COMPLIANCE")),
                        c.integer("storage.auditRetentionDays"), c.integer("storage.accessLogRetentionDays")),
                new Queues(c.integer("queues.visibilityTimeoutSeconds"), c.integer("queues.maxReceiveCount")),
                new App(
                        new Ai(c.string("app.ai.speechVideo"), c.string("app.ai.speechVoice"),
                                c.string("app.ai.translation"), c.string("app.ai.llm"),
                                c.string("app.ai.moderation"), c.string("app.ai.detection"),
                                c.optional("app.ai.bedrockModelId"), c.optional("app.ai.bhashiniComputeUrl"),
                                c.optional("app.ai.bhashiniAsrServiceId")),
                        new Notifications(c.optional("app.notifications.iosPlatformArn"),
                                c.optional("app.notifications.androidPlatformArn")),
                        new Auth(c.oneOf("app.auth.provider", Set.of("cognito", "testers")),
                                c.optional("app.auth.testerPhones").orElse(""))),
                new Alarms(c.optional("alarms.email"), c.number("alarms.apiP95Seconds"),
                        c.number("alarms.draftReadyP95Seconds"), c.number("alarms.api5xxPercent"),
                        c.integer("alarms.outboxOldestAgeSeconds"), c.integer("alarms.hallucinationsPerHour"),
                        c.integer("alarms.aiFailuresPerHour"), c.integer("alarms.speechFallbacksPerHour"),
                        c.integer("alarms.rejectedOutputsPerHour")),
                new Dr(c.bool("dr.enabled"), c.string("dr.region")));
        c.check(deployment.account().isEmpty() || ACCOUNT_ID.matcher(deployment.account()).matches(),
                "account must be a 12-digit AWS account ID");
        c.check(deployment.app().ai().llm().equals("bedrock") ? deployment.app().ai().bedrockModelId().isPresent() : true,
                "app.ai.bedrockModelId is required when app.ai.llm = bedrock (set SAKSHAM_BEDROCK_MODEL_ID)");
        c.check(!deployment.app().ai().uses("bhashini") || deployment.app().ai().bhashiniComputeUrl().isPresent(),
                "app.ai.bhashiniComputeUrl is required when Bhashini is used");
        c.check(!(target.equals("prod") && deployment.app().auth().provider().equals("testers")),
                "app.auth.provider = testers is not allowed in prod");
        c.check(!deployment.app().auth().provider().equals("testers") || !deployment.app().auth().testerPhones().isBlank(),
                "app.auth.testerPhones is required for testers sign-in (set SAKSHAM_TESTER_PHONES)");
        c.check(deployment.images().api().isPresent() == deployment.images().worker().isPresent(),
                "images.api and images.worker must be set together");
        c.check(deployment.database().minCapacity() <= deployment.database().maxCapacity(),
                "database.minCapacity must not exceed maxCapacity");
        c.failIfProblems();
        return deployment;
    }

    /** Reads values and collects problems instead of throwing on the first. */
    private static final class Reader {
        private final Config c;
        private final String target;
        private final List<String> problems = new ArrayList<>();

        Reader(Config c, String target) {
            this.c = c;
            this.target = target;
        }

        String string(String path) {
            return c.getString(path);
        }

        int integer(String path) {
            var value = c.getInt(path);
            check(value >= 0, path + " must not be negative");
            return value;
        }

        double number(String path) {
            return c.getDouble(path);
        }

        boolean bool(String path) {
            return c.getBoolean(path);
        }

        Optional<String> optional(String path) {
            return c.hasPath(path) && !c.getString(path).isBlank() ? Optional.of(c.getString(path)) : Optional.empty();
        }

        String required(String path, String hint) {
            var value = optional(path);
            if (value.isEmpty()) problems.add(path + " is required (" + hint + ")");
            return value.orElse("");
        }

        String oneOf(String path, Set<String> allowed) {
            var value = c.getString(path);
            check(allowed.contains(value), path + " must be one of " + allowed);
            return value;
        }

        Task task(String path) {
            var task = new Task(integer(path + ".cpu"), integer(path + ".memoryMiB"), integer(path + ".minTasks"),
                    integer(path + ".maxTasks"));
            check(task.minTasks() <= task.maxTasks(), path + ".minTasks must not exceed maxTasks");
            return task;
        }

        void check(boolean ok, String problem) {
            if (!ok) problems.add(problem);
        }

        void failIfProblems() {
            if (!problems.isEmpty()) {
                throw new IllegalStateException("infra.conf (" + target + "):\n  - " + String.join("\n  - ", problems));
            }
        }
    }
}
