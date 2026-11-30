package in.sakshambharat.worker;

import static org.assertj.core.api.Assertions.assertThatCode;

import com.google.inject.Guice;
import com.google.inject.Stage;
import com.typesafe.config.ConfigFactory;
import in.sakshambharat.platform.config.ConfigLoader;
import in.sakshambharat.platform.config.Environment;
import java.util.Map;
import org.junit.jupiter.api.Test;

/**
 * The worker's object graph is complete for every environment. Guice's TOOL stage checks every
 * binding without creating anything, so no database or AWS is needed.
 */
class WiringTest {
    /** The values ECS injects in beta and prod (placeholders). */
    static final Map<String, Object> AWS_ENV = Map.ofEntries(
            Map.entry("DB_URL", "jdbc:postgresql://db:5432/saksham"), Map.entry("DB_USER", "saksham"),
            Map.entry("DB_PASSWORD", "x"), Map.entry("MEDIA_BUCKET", "media"), Map.entry("AUDIT_BUCKET", "audit"),
            Map.entry("PIPELINE_QUEUE_URL", "https://sqs/p"), Map.entry("FILING_QUEUE_URL", "https://sqs/f"),
            Map.entry("NOTIFICATIONS_QUEUE_URL", "https://sqs/n"), Map.entry("COGNITO_USER_POOL_ID", "pool"),
            Map.entry("COGNITO_CLIENT_ID", "client"), Map.entry("BEDROCK_MODEL_ID", "model"),
            Map.entry("SARVAM_API_KEY", "key"));

    @Test
    void wiresInEveryEnvironment() {
        for (var env : Environment.values()) {
            var config = env == Environment.TEST ? ConfigLoader.load(env)
                    : ConfigLoader.load(env, ConfigFactory.parseMap(AWS_ENV));
            assertThatCode(() -> Guice.createInjector(Stage.TOOL, WorkerMain.modules(config)))
                    .as("worker wiring in %s", env).doesNotThrowAnyException();
        }
    }
}
