package in.sakshambharat.infra;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.typesafe.config.ConfigFactory;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import software.amazon.awscdk.App;
import software.amazon.awscdk.assertions.Annotations;
import software.amazon.awscdk.assertions.Match;
import software.amazon.awscdk.assertions.Template;

/** Synthesises beta and prod with cdk-nag and checks what the stack promises (ADR 0011, 0024, 0025). */
class SakshamStackTest {
    private static final String BETA_ACCOUNT = "111111111111";
    private static final String PROD_ACCOUNT = "222222222222";

    private static Deployment deployment(String target, Map<String, Object> overrides) {
        var values = new HashMap<String, Object>(Map.of(
                "beta.account", BETA_ACCOUNT,
                "prod.account", PROD_ACCOUNT,
                "beta.app.ai.bedrockModelId", "apac.model-v1",
                "beta.app.auth.testerPhones", "+919000000001",
                "prod.app.ai.bedrockModelId", "apac.model-v1"));
        // Prebuilt images, as CI deploys them (also keeps synth from fingerprinting the repository).
        for (var env : List.of("beta", "prod")) {
            values.put(env + ".images.api", "123456789012.dkr.ecr.ap-south-1.amazonaws.com/saksham-api:test");
            values.put(env + ".images.worker", "123456789012.dkr.ecr.ap-south-1.amazonaws.com/saksham-worker:test");
        }
        values.putAll(overrides);
        var root = ConfigFactory.parseMap(values).withFallback(ConfigFactory.parseResources("infra.conf")).resolve();
        return Deployment.load(target, root);
    }

    /** Builds and synthesises; cdk-nag throws from synth if any finding is unacknowledged. */
    private static SakshamStack synth(Deployment d) {
        var app = new App();
        var stack = InfraApp.build(app, d);
        app.synth();
        return stack;
    }

    @Test
    void betaPassesCdkNagAndKeepsDataPrivate() {
        var stack = synth(deployment("beta", Map.of()));
        assertThat(Annotations.fromStack(stack).findError("*", Match.anyValue())).isEmpty();

        var t = Template.fromStack(stack);
        t.resourceCountIs("AWS::SQS::Queue", 6); // three queues and their dead-letter queues
        t.hasResourceProperties("AWS::RDS::DBInstance", Map.of(
                "Engine", "postgres", "StorageEncrypted", true, "DeletionProtection", true));
        t.hasResourceProperties("AWS::S3::Bucket", Map.of("ObjectLockEnabled", true,
                "ObjectLockConfiguration", Map.of("Rule", Map.of("DefaultRetention",
                        Map.of("Mode", "GOVERNANCE", "Days", 365)))));
        t.hasResourceProperties("AWS::Cognito::UserPool", Map.of("UsernameAttributes", List.of("phone_number")));
        t.resourceCountIs("AWS::WAFv2::WebACLAssociation", 0); // WAF is off in beta (cost)
        // No DR copy in beta.
        assertThat(t.toJSON().toString()).doesNotContain("ap-south-2");
    }

    @Test
    void buildsImagesFromTheRepositoryWhenNoneAreGiven(@org.junit.jupiter.api.io.TempDir java.nio.file.Path repo)
            throws Exception {
        // A minimal repository, so the test doesn't depend on (or walk) this machine's checkout.
        java.nio.file.Files.createDirectories(repo.resolve("backend"));
        java.nio.file.Files.writeString(repo.resolve("backend/Dockerfile"), "FROM scratch AS api\nFROM scratch AS worker\n");
        var stack = synth(deployment("beta", Map.of("beta.images.api", "", "beta.images.worker", "",
                "beta.repoRoot", repo.toString())));
        var json = Template.fromStack(stack).toJSON().toString();
        assertThat(json).contains("cdk-hnb659fds-container-assets").doesNotContain("saksham-api:test");
    }

    @Test
    void theImageBuildContextHoldsTheBackendAndTheContractOnly() throws Exception {
        var outdir = java.nio.file.Files.createTempDirectory("cdk-out");
        var app = new App(software.amazon.awscdk.AppProps.builder().outdir(outdir.toString()).build());
        InfraApp.build(app, deployment("beta", Map.of("beta.images.api", "", "beta.images.worker", "")));
        app.synth();
        try (var assets = java.nio.file.Files.list(outdir)) {
            var context = assets.filter(p -> java.nio.file.Files.exists(p.resolve("backend/Dockerfile"))).findFirst()
                    .orElseThrow(() -> new AssertionError("no staged build context contains backend/Dockerfile"));
            assertThat(context.resolve("packages/contracts/openapi/openapi.json")).exists();
            assertThat(context.resolve("backend/api/src/main/java")).isDirectory();
            // The web image builds from apps/mobile; its native projects (gigabytes) never ship.
            assertThat(context.resolve("apps/mobile/ios")).doesNotExist();
            assertThat(context.resolve("apps/mobile/android")).doesNotExist();
            assertThat(context.resolve("apps/mobile/node_modules")).doesNotExist();
            assertThat(context.resolve("node_modules")).doesNotExist();
            assertThat(context.resolve("backend/api/build")).doesNotExist();
        }
    }

    @Test
    void servicesGetConfigFromEnvironmentAndSecretsFromSecretsManager() {
        var t = Template.fromStack(synth(deployment("beta", Map.of())));
        var environment = Match.arrayWith(List.of(
                Map.of("Name", "SAKSHAM_ENV", "Value", "beta"),
                Map.of("Name", "AI_LLM_PROVIDER", "Value", "bedrock"),
                Map.of("Name", "AI_MODERATION_PROVIDER", "Value", "rekognition")));
        var secrets = Match.arrayWith(List.of(Match.objectLike(Map.of("Name", "DB_PASSWORD"))));
        var api = Match.objectLike(Map.of("Name", "api", "Environment", environment, "Secrets", secrets));
        t.hasResourceProperties("AWS::ECS::TaskDefinition",
                Map.of("ContainerDefinitions", Match.arrayWith(List.of(api))));
        // The migrate task runs the API image with `migrate`.
        t.hasResourceProperties("AWS::ECS::TaskDefinition", Map.of("ContainerDefinitions", Match.arrayWith(List.of(
                Match.objectLike(Map.of("Name", "migrate", "Command", List.of("migrate")))))));
        // Metrics may only be written to the Saksham namespace.
        assertThat(t.toJSON().toString()).contains("cloudwatch:namespace");
    }

    @Test
    void prodLocksAuditForSevenYearsAndCopiesBackupsToTheDrRegion() {
        var app = new App();
        var stack = InfraApp.build(app, deployment("prod", Map.of()));
        app.synth(); // cdk-nag validates prod and the DR stack
        var t = Template.fromStack(stack);
        t.hasResourceProperties("AWS::S3::Bucket", Map.of("ObjectLockConfiguration", Map.of("Rule",
                Map.of("DefaultRetention", Map.of("Mode", "COMPLIANCE", "Days", 2555)))));
        assertThat(t.toJSON().toString()).contains("arn:aws:backup:ap-south-2:" + PROD_ACCOUNT
                + ":backup-vault:saksham-prod-dr");
        var dr = (software.amazon.awscdk.Stack) app.getNode().findChild("Saksham-prod-dr");
        assertThat(dr.getRegion()).isEqualTo("ap-south-2");
        Template.fromStack(dr).resourceCountIs("AWS::Backup::BackupVault", 1);
    }

    @Test
    void alarmsCoverEverySloAndAiQualitySignal() {
        var t = Template.fromStack(synth(deployment("beta", Map.of())));
        var json = t.toJSON().toString();
        for (var metric : List.of("saksham.pipeline.draft_ready_latency.percentile.value",
                "saksham.outbox.oldest_age_seconds.value", "saksham.ai.hallucination.flagged.count",
                "saksham.ai.call.count", "saksham.ai.speech_fallback.count", "saksham.ai.output_rejected.count")) {
            assertThat(json).as(metric).contains(metric);
        }
        t.hasResourceProperties("AWS::CloudWatch::Alarm", Map.of("ExtendedStatistic", "p95",
                "MetricName", "TargetResponseTime", "Threshold", 0.3));
        t.resourceCountIs("AWS::CloudWatch::Dashboard", 1);
    }

    @Test
    void bedrockRequiresAModelAndGetsInRegionAccessOnly() {
        assertThatThrownBy(() -> deployment("beta", Map.of("beta.app.ai.bedrockModelId", "")))
                .hasMessageContaining("app.ai.bedrockModelId is required");
        var t = Template.fromStack(synth(deployment("beta", Map.of())));
        var modelId = Match.arrayWith(List.of(Map.of("Name", "BEDROCK_MODEL_ID", "Value", "apac.model-v1")));
        t.hasResourceProperties("AWS::ECS::TaskDefinition", Map.of("ContainerDefinitions",
                Match.arrayWith(List.of(Match.objectLike(Map.of("Name", "worker", "Environment", modelId))))));
    }

    @Test
    void rekognitionAccessOnlyWhenItIsUsed() {
        var withRekognition = Template.fromStack(synth(deployment("beta", Map.of()))).toJSON().toString();
        assertThat(withRekognition).contains("rekognition:DetectModerationLabels").contains("rekognition:DetectLabels");
        var without = Template.fromStack(synth(deployment("beta",
                Map.of("beta.app.ai.moderation", "mock", "beta.app.ai.detection", "mock")))).toJSON().toString();
        assertThat(without).doesNotContain("rekognition:");
    }

    @Test
    void operatorValuesComeFromTheAppSecretAndTesterSignInIsBetaOnly() {
        var beta = Template.fromStack(synth(deployment("beta", Map.of()))).toJSON().toString();
        assertThat(beta).contains("saksham/beta/app").contains("LOCAL_OTP_CODE").contains("LOCAL_TOKEN_SECRET")
                .contains("TESTER_PHONES").contains("SARVAM_API_KEY");
        // The Sarvam key is wired in only while a Sarvam provider is configured.
        var withoutSarvam = Template.fromStack(synth(deployment("beta", Map.of(
                "beta.app.ai.speechVideo", "transcribe,none", "beta.app.ai.speechVoice", "transcribe,none",
                "beta.app.ai.translation", "amazon")))).toJSON().toString();
        assertThat(withoutSarvam).doesNotContain("SARVAM_API_KEY");
        assertThatThrownBy(() -> deployment("prod", Map.of("prod.app.auth.provider", "testers",
                "prod.app.auth.testerPhones", "+919000000001")))
                .hasMessageContaining("testers is not allowed in prod");
    }

    @Test
    void betaIsTheCheapShapeWithOneHttpsAddressForWebAndApi() {
        var t = Template.fromStack(synth(deployment("beta", Map.of())));
        t.resourceCountIs("AWS::EC2::NatGateway", 0);
        t.resourceCountIs("AWS::RDS::DBCluster", 0);
        t.hasResourceProperties("AWS::RDS::DBInstance", Map.of("DBInstanceClass", "db.t4g.micro", "MultiAZ", false,
                "StorageEncrypted", true));
        t.resourceCountIs("AWS::WAFv2::WebACL", 0);
        var json = t.toJSON().toString();
        assertThat(json).contains("/v1/*").contains("/health/*");
        // Cross-region drafting profile: the profile plus the model in the regions it routes to.
        assertThat(json).contains("inference-profile/apac.model-v1").contains("arn:aws:bedrock:*::foundation-model/model-v1");
    }

    @Test
    void httpsWhenACertificateIsConfigured() {
        var cert = "arn:aws:acm:ap-south-1:" + BETA_ACCOUNT + ":certificate/abc";
        var t = Template.fromStack(synth(deployment("beta", Map.of("beta.edge.certificateArn", cert))));
        t.hasResourceProperties("AWS::ElasticLoadBalancingV2::Listener", Map.of("Protocol", "HTTPS", "Port", 443));
    }

    @Test
    void reportsEveryConfigProblemAtOnce() {
        var root = ConfigFactory.parseResources("infra.conf").resolve();
        assertThatThrownBy(() -> Deployment.load("prod", root))
                .hasMessageContaining("account is required (set SAKSHAM_PROD_ACCOUNT_ID)")
                .hasMessageContaining("app.ai.bedrockModelId is required");
        assertThatThrownBy(() -> deployment("beta", Map.of("beta.account", "12345")))
                .hasMessageContaining("12-digit");
        assertThatThrownBy(() -> Deployment.load("staging", root)).hasMessageContaining("-c env=beta|prod");
        assertThatThrownBy(() -> deployment("beta", Map.of("beta.images.worker", "")))
                .hasMessageContaining("images.api and images.worker must be set together");
        assertThatThrownBy(() -> deployment("beta", Map.of("beta.storage.auditLockMode", "NONE")))
                .hasMessageContaining("auditLockMode must be one of");
    }
}
