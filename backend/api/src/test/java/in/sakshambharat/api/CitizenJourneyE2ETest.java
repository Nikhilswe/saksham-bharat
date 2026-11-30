package in.sakshambharat.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

import com.google.inject.Injector;
import com.typesafe.config.ConfigFactory;
import in.sakshambharat.api.http.HttpServer;
import in.sakshambharat.platform.concurrent.Lifecycle;
import in.sakshambharat.platform.config.ConfigLoader;
import in.sakshambharat.platform.config.Environment;
import in.sakshambharat.platform.json.Json;
import in.sakshambharat.worker.WorkerMain;
import java.net.ServerSocket;
import java.net.URI;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.wait.strategy.Wait;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * The whole backend, end to end: the real API and worker processes (in-process), real Postgres,
 * an S3-compatible store (SeaweedFS) and an SQS-compatible queue (ElasticMQ), driving the
 * citizen's journey over HTTP:
 *
 * <pre>
 * sign in → consent → upload video → create → AI draft → edit → submit → filed → assigned
 *   → resolved → confirm with video → closed
 * </pre>
 *
 * Every request and response is validated against the OpenAPI generated from packages/contracts.
 */
@Tag("integration")
class CitizenJourneyE2ETest {
    private static final Duration PATIENCE = Duration.ofSeconds(90);

    private static PostgreSQLContainer postgres;
    private static GenericContainer<?> s3;
    private static GenericContainer<?> sqs;
    private static Injector api;
    private static Injector worker;
    private static ContractClient client;
    private static int apiMetricsPort;
    private static int workerMetricsPort;

    @BeforeAll
    static void start() throws Exception {
        postgres = new PostgreSQLContainer("postgres:16.15-alpine3.23");
        s3 = new GenericContainer<>("chrislusf/seaweedfs:4.54")
                .withCommand("server", "-dir=/data", "-s3", "-s3.port=8333")
                .withExposedPorts(8333, 9333)
                .waitingFor(Wait.forHttp("/cluster/healthz").forPort(9333).forStatusCode(200));
        sqs = new GenericContainer<>("softwaremill/elasticmq-native:1.7.1").withExposedPorts(9324)
                .waitingFor(Wait.forListeningPort());
        postgres.start();
        s3.start();
        sqs.start();

        var s3Url = "http://" + s3.getHost() + ":" + s3.getMappedPort(8333);
        var sqsUrl = "http://" + sqs.getHost() + ":" + sqs.getMappedPort(9324);
        apiMetricsPort = freePort();
        workerMetricsPort = freePort();
        Map<String, Object> overrides = new java.util.HashMap<>(Map.ofEntries(
                Map.entry("saksham.http.port", 0),
                Map.entry("saksham.database.url", postgres.getJdbcUrl()),
                Map.entry("saksham.database.user", postgres.getUsername()),
                Map.entry("saksham.database.password", postgres.getPassword()),
                Map.entry("saksham.aws.endpoints.s3", s3Url),
                Map.entry("saksham.aws.endpoints.sqs", sqsUrl),
                Map.entry("saksham.queues.pipeline", sqsUrl + "/000000000000/saksham-e2e-pipeline"),
                Map.entry("saksham.queues.filing", sqsUrl + "/000000000000/saksham-e2e-filing"),
                Map.entry("saksham.queues.notifications", sqsUrl + "/000000000000/saksham-e2e-notifications"),
                Map.entry("saksham.queues.waitTime", "1s"),
                Map.entry("saksham.queues.visibilityTimeout", "10s"),
                // No ffmpeg on CI hosts; the Docker image runs the real decoder.
                Map.entry("saksham.pipeline.mediaProcessor", "passthrough"),
                Map.entry("saksham.filing.mock.assignAfter", "1s"),
                Map.entry("saksham.filing.mock.resolveAfter", "3s"),
                Map.entry("saksham.tracker.pollEvery", "500ms"),
                Map.entry("saksham.complaints.followUpEvery", "1s"),
                Map.entry("saksham.outbox.pollEvery", "200ms")));
        var apiConfig = ConfigLoader.load(Environment.TEST, ConfigFactory.parseMap(withPort(overrides, apiMetricsPort)));
        var workerConfig = ConfigLoader.load(Environment.TEST,
                ConfigFactory.parseMap(withPort(overrides, workerMetricsPort)));

        api = ApiMain.boot(apiConfig);
        worker = WorkerMain.boot(workerConfig);
        var port = api.getInstance(HttpServer.class).port();
        var openApi = Files.readString(Path.of("../../packages/contracts/openapi/openapi.json"));
        client = new ContractClient("http://localhost:" + port, openApi, Json.newMapper());
    }

    private static Map<String, Object> withPort(Map<String, Object> base, int metricsPort) {
        var copy = new java.util.HashMap<>(base);
        copy.put("saksham.metrics.prometheusPort", metricsPort);
        return copy;
    }

    @AfterAll
    static void stop() {
        if (worker != null) worker.getInstance(Lifecycle.class).stop();
        if (api != null) api.getInstance(Lifecycle.class).stop();
        if (sqs != null) sqs.stop();
        if (s3 != null) s3.stop();
        if (postgres != null) postgres.stop();
    }

    @Test
    void aCitizenReportsAndTracksAComplaintToClosure() throws Exception {
        // ---- sign in ----
        var challenge = client.post("/v1/auth/otp", Map.of("phone", "98765 43210"));
        assertThat(challenge.status()).isEqualTo(200);
        var tokens = client.post("/v1/auth/otp/verify", Map.of("phone", "9876543210",
                "session", challenge.body().get("session").asText(), "code", "123456"));
        assertThat(tokens.status()).isEqualTo(200);
        client.signIn(tokens.body().get("accessToken").asText());
        assertThat(client.get("/v1/me").body().get("phoneMasked").asText()).isEqualTo("+91 ••••• •3210");

        // ---- media needs consent first (DPDP) ----
        var blocked = client.post("/v1/media/uploads", uploadOf(UUID.randomUUID(), new byte[] {1}));
        assertThat(blocked.status()).isEqualTo(403);
        assertThat(blocked.body().get("code").asText()).isEqualTo("CONSENT_REQUIRED");

        var notices = client.get("/v1/consent/notices").body().get("notices");
        var decisions = new java.util.ArrayList<Map<String, Object>>();
        notices.forEach(n -> decisions.add(Map.of("purpose", n.get("purpose").asText(),
                "noticeVersion", n.get("version").asText(), "granted", true)));
        var consent = client.post("/v1/me/consents", Map.of("decisions", decisions));
        assertThat(consent.body().get("complete").asBoolean()).isTrue();

        // ---- report: upload a video and create the complaint ----
        var video = upload(randomBytes(12_000));
        var created = client.post("/v1/complaints", Map.of("mediaIds", List.of(video),
                "place", Map.of("point", Map.of("lat", 28.6139, "lng", 77.209, "accuracyM", 8), "city", "Delhi",
                        "ward", "Ward 12"),
                "capturedAt", Instant.now().toString()));
        assertThat(created.status()).isEqualTo(201);
        var id = created.body().get("id").asText();
        assertThat(created.body().get("publicRef").asText()).matches("SB-\\d{4}-\\d{5}");
        assertThat(created.body().get("status").asText()).isEqualTo("DRAFTING");

        // ---- the worker drafts it ----
        var ready = awaitStatus(id, "DRAFT_READY");
        var draft = ready.get("draft");
        assertThat(draft.get("category").asText()).isEqualTo("streetlight");
        assertThat(draft.get("departmentId").asText()).isEqualTo("mcd-electrical"); // rules-first routing
        assertThat(draft.get("department").get("name").asText()).contains("Electrical");
        assertThat(draft.get("version").asInt()).isEqualTo(1);

        // ---- edit, then submit the reviewed version ----
        var edited = client.patch("/v1/complaints/" + id + "/draft",
                Map.of("expectedVersion", 1, "changes", Map.of("title", "Lamp post dark for three days")));
        assertThat(edited.body().get("draft").get("version").asInt()).isEqualTo(2);
        assertThat(edited.body().get("draft").get("editedFields").get(0).asText()).isEqualTo("title");

        var stale = client.post("/v1/complaints/" + id + "/submit", Map.of("draftVersion", 1));
        assertThat(stale.status()).isEqualTo(409);

        var submitKey = UUID.randomUUID().toString();
        var submitted = client.withKey("POST", "/v1/complaints/" + id + "/submit", Map.of("draftVersion", 2), submitKey);
        assertThat(submitted.body().get("status").asText()).isEqualTo("SUBMITTED");
        // A network retry with the same key replays the original reply instead of failing.
        var replay = client.withKey("POST", "/v1/complaints/" + id + "/submit", Map.of("draftVersion", 2), submitKey);
        assertThat(replay.body()).isEqualTo(submitted.body());

        // ---- filed, assigned and resolved by the (mock) portal via the worker ----
        var filed = awaitStatus(id, "FILED", "ASSIGNED", "RESOLVED_PENDING_CONFIRMATION");
        assertThat(filed.get("filing").get("reference").asText()).startsWith("MOCK-");
        assertThat(filed.get("slaDueAt").isNull()).isFalse();
        awaitStatus(id, "RESOLVED_PENDING_CONFIRMATION");

        // ---- the citizen confirms with a short video ----
        var proof = upload(randomBytes(5_000));
        var closed = client.post("/v1/complaints/" + id + "/confirm-resolution",
                Map.of("resolved", true, "videoMediaId", proof));
        assertThat(closed.body().get("status").asText()).isEqualTo("CLOSED");

        var timeline = new java.util.ArrayList<String>();
        closed.body().get("timeline").forEach(e -> timeline.add(e.get("status").asText()));
        assertThat(timeline).containsSubsequence("DRAFTING", "DRAFT_READY", "SUBMITTED", "FILED", "ASSIGNED",
                "RESOLVED_PENDING_CONFIRMATION", "CLOSED");

        var list = client.get("/v1/complaints?limit=10").body();
        assertThat(list.get("items").get(0).get("status").asText()).isEqualTo("CLOSED");
        assertThat(list.get("items").get(0).get("progress").asDouble()).isEqualTo(1.0);
    }

    @Test
    void enforcesAuthIdempotencyAndValidation() throws Exception {
        var anonymous = client.raw("GET", "/v1/me", null, Map.of("Authorization", "Bearer forged"));
        assertThat(anonymous.status()).isEqualTo(401);
        assertThat(anonymous.body().get("code").asText()).isEqualTo("UNAUTHENTICATED");
        assertThat(anonymous.headers()).containsKey("x-correlation-id");

        var challenge = client.post("/v1/auth/otp", Map.of("phone", "9876543299"));
        var tokens = client.post("/v1/auth/otp/verify", Map.of("phone", "9876543299",
                "session", challenge.body().get("session").asText(), "code", "123456"));
        var token = tokens.body().get("accessToken").asText();

        var noKey = client.raw("POST", "/v1/me/data-requests", Map.of("kind", "export"),
                Map.of("Authorization", "Bearer " + token));
        assertThat(noKey.status()).isEqualTo(400);
        assertThat(noKey.body().get("fieldErrors").has("Idempotency-Key")).isTrue();

        var badPhone = client.raw("POST", "/v1/auth/otp", Map.of("phone", "+1 415 555 0100"), Map.of());
        assertThat(badPhone.body().get("code").asText()).isEqualTo("VALIDATION_FAILED");

        var unknownField = client.raw("POST", "/v1/auth/otp", Map.of("phone", "9876543210", "extra", 1), Map.of());
        assertThat(unknownField.status()).isEqualTo(400);

        var missing = client.raw("GET", "/v1/complaints/" + UUID.randomUUID(), null,
                Map.of("Authorization", "Bearer " + token));
        assertThat(missing.status()).isEqualTo(404);
    }

    @Test
    void buyingAPlanIsApprovedAtOnceWithTheMockProvider() throws Exception {
        var challenge = client.post("/v1/auth/otp", Map.of("phone", "9876543288"));
        var tokens = client.post("/v1/auth/otp/verify", Map.of("phone", "9876543288",
                "session", challenge.body().get("session").asText(), "code", "123456"));
        client.signIn(tokens.body().get("accessToken").asText());

        var before = client.get("/v1/billing/plans").body();
        assertThat(before.get("current").get("plan").asText()).isEqualTo("free");
        assertThat(before.get("current").get("validUntil").isNull()).isTrue();
        assertThat(before.get("offers")).hasSize(4);

        var bought = client.post("/v1/billing/checkout", Map.of("plan", "plus"));
        assertThat(bought.status()).isEqualTo(200);
        assertThat(bought.body().get("status").asText()).isEqualTo("approved");
        assertThat(bought.body().get("subscription").get("plan").asText()).isEqualTo("plus");

        var after = client.get("/v1/billing/plans").body();
        assertThat(after.get("current").get("monthlyComplaints").asInt()).isEqualTo(50);

        var free = client.raw("POST", "/v1/billing/checkout", Map.of("plan", "free"),
                Map.of("Authorization", "Bearer " + tokens.body().get("accessToken").asText(),
                        "Idempotency-Key", java.util.UUID.randomUUID().toString()));
        assertThat(free.status()).isEqualTo(400);
    }

    @Test
    void exposesHealthAndMetrics() throws Exception {
        assertThat(client.get("/health/ready").body().get("status").asText()).isEqualTo("ready");
        client.get("/health/live");
        var apiMetrics = scrape(apiMetricsPort);
        assertThat(apiMetrics).contains("saksham_http_server_requests_seconds_count").contains("hikaricp_connections");
        await().atMost(PATIENCE).untilAsserted(() -> assertThat(scrape(workerMetricsPort))
                .contains("saksham_outbox_backlog"));
    }

    // ---- helpers ----------------------------------------------------------------------------------

    /** Uploads bytes through pre-signed multipart URLs, as the app does; returns the media ID. */
    private static String upload(byte[] bytes) throws Exception {
        var mediaId = UUID.randomUUID();
        var plan = client.post("/v1/media/uploads", uploadOf(mediaId, bytes));
        assertThat(plan.status()).isEqualTo(201);
        var parts = new java.util.ArrayList<Map<String, Object>>();
        var partSize = plan.body().get("partSizeBytes").asLong();
        for (var part : plan.body().get("parts")) {
            var n = part.get("partNumber").asInt();
            var from = (int) ((n - 1) * partSize);
            var to = (int) Math.min(bytes.length, from + partSize);
            var put = client.http().send(HttpRequest.newBuilder(URI.create(part.get("url").asText()))
                    .PUT(HttpRequest.BodyPublishers.ofByteArray(java.util.Arrays.copyOfRange(bytes, from, to))).build(),
                    HttpResponse.BodyHandlers.ofString());
            assertThat(put.statusCode()).as("part upload: %s", put.body()).isEqualTo(200);
            parts.add(Map.of("partNumber", n, "etag", put.headers().firstValue("ETag").orElseThrow()));
        }
        var complete = client.post("/v1/media/uploads/" + mediaId + "/complete",
                Map.of("uploadId", plan.body().get("uploadId").asText(), "parts", parts));
        assertThat(complete.status()).isEqualTo(204);
        return mediaId.toString();
    }

    private static Map<String, Object> uploadOf(UUID mediaId, byte[] bytes) throws Exception {
        var sha = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        return Map.of("mediaId", mediaId.toString(), "kind", "video", "mimeType", "video/mp4",
                "sizeBytes", bytes.length, "durationMs", 10_000, "sha256", sha);
    }

    private static com.fasterxml.jackson.databind.JsonNode awaitStatus(String id, String... accepted) {
        var holder = new com.fasterxml.jackson.databind.JsonNode[1];
        await().atMost(PATIENCE).pollInterval(Duration.ofMillis(300)).untilAsserted(() -> {
            var body = client.get("/v1/complaints/" + id).body();
            assertThat(List.of(accepted)).contains(body.get("status").asText());
            holder[0] = body;
        });
        return holder[0];
    }

    private static String scrape(int port) throws Exception {
        return client.http().send(HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/metrics")).build(),
                HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8)).body();
    }

    private static byte[] randomBytes(int n) {
        var bytes = new byte[n];
        ThreadLocalRandom.current().nextBytes(bytes);
        return bytes;
    }

    private static int freePort() throws Exception {
        try (var socket = new ServerSocket(0)) {
            return socket.getLocalPort();
        }
    }
}
