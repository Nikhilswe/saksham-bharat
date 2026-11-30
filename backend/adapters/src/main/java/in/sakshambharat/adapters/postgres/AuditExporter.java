package in.sakshambharat.adapters.postgres;

import com.google.inject.Inject;
import com.google.inject.Singleton;
import in.sakshambharat.platform.config.AppConfig;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.HexFormat;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.s3.S3Client;

/**
 * Tamper evidence for the audit trail (ADR 0021): new audit rows are exported as JSON lines to a
 * bucket with S3 Object Lock (compliance mode, configured by CDK). Each batch is hash-chained:
 * its hash covers the previous batch's hash, so any edit or gap breaks the chain.
 */
@Singleton
public final class AuditExporter {
    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("yyyy/MM/dd").withZone(ZoneOffset.UTC);

    private final JdbiTransactions db;
    private final S3Client s3;
    private final AppConfig config;

    @Inject
    public AuditExporter(JdbiTransactions db, S3Client s3, AppConfig config) {
        this.db = db;
        this.s3 = s3;
        this.config = config;
    }

    private record State(long lastExportedId, String lastHash) {}

    /**
     * Exports the next batch; returns how many rows it exported (0 when up to date). Runs in one
     * transaction holding the state row lock, so concurrent workers can't fork the hash chain.
     */
    public int exportNextBatch() {
        var bucket = config.auditExport().bucket().orElseThrow();
        return db.inTransaction(() -> db.withHandle(h -> {
            var state = h.createQuery("select last_exported_id, last_hash from audit_export_state where id = 1 for update")
                    .map((rs, ctx) -> new State(rs.getLong("last_exported_id"), rs.getString("last_hash"))).one();
            var rows = h.createQuery("select id, to_jsonb(a)::text as row from audit_log a where id > :after order by id limit :limit")
                    .bind("after", state.lastExportedId()).bind("limit", config.auditExport().batchSize())
                    .map((rs, ctx) -> new Row(rs.getLong("id"), rs.getString("row"))).list();
            if (rows.isEmpty()) return 0;

            var body = new StringBuilder();
            rows.forEach(r -> body.append(r.json()).append('\n'));
            var hash = sha256(state.lastHash() + "\n" + body);
            var key = "audit/%s/%019d-%019d.jsonl".formatted(DAY.format(java.time.Instant.now()), rows.getFirst().id(),
                    rows.getLast().id());
            s3.putObject(b -> b.bucket(bucket).key(key).contentType("application/x-ndjson")
                    .metadata(java.util.Map.of("previous-hash", state.lastHash(), "hash", hash)),
                    RequestBody.fromString(body.toString(), StandardCharsets.UTF_8));
            h.createUpdate("update audit_export_state set last_exported_id = :id, last_hash = :hash where id = 1")
                    .bind("id", rows.getLast().id()).bind("hash", hash).execute();
            return rows.size();
        }));
    }

    private record Row(long id, String json) {}

    static String sha256(String text) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
