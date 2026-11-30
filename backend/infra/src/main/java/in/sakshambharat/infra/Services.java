package in.sakshambharat.infra;

import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.services.applicationautoscaling.EnableScalingProps;
import software.amazon.awscdk.services.applicationautoscaling.ScalingInterval;
import software.amazon.awscdk.services.certificatemanager.Certificate;
import software.amazon.awscdk.services.ec2.SubnetSelection;
import software.amazon.awscdk.services.ec2.SubnetType;
import software.amazon.awscdk.services.ecr.assets.Platform;
import software.amazon.awscdk.services.ecs.AssetImageProps;
import software.amazon.awscdk.services.ecs.Cluster;
import software.amazon.awscdk.services.ecs.ContainerDefinitionOptions;
import software.amazon.awscdk.services.ecs.ContainerImage;
import software.amazon.awscdk.services.ecs.ContainerInsights;
import software.amazon.awscdk.services.ecs.CpuArchitecture;
import software.amazon.awscdk.services.ecs.CpuUtilizationScalingProps;
import software.amazon.awscdk.services.ecs.DeploymentCircuitBreaker;
import software.amazon.awscdk.services.ecs.FargateService;
import software.amazon.awscdk.services.ecs.FargateTaskDefinition;
import software.amazon.awscdk.services.ecs.LogDriver;
import software.amazon.awscdk.services.ecs.AwsLogDriverProps;
import software.amazon.awscdk.services.ecs.OperatingSystemFamily;
import software.amazon.awscdk.services.ecs.RuntimePlatform;
import software.amazon.awscdk.services.ecs.Secret;
import software.amazon.awscdk.services.ecs.patterns.ApplicationLoadBalancedFargateService;
import software.amazon.awscdk.services.ecs.patterns.ApplicationLoadBalancedTaskImageOptions;
import software.amazon.awscdk.services.elasticloadbalancingv2.ApplicationProtocol;
import software.amazon.awscdk.services.elasticloadbalancingv2.SslPolicy;
import software.amazon.awscdk.services.iam.PolicyStatement;
import software.amazon.awscdk.services.iam.Role;
import software.amazon.awscdk.services.iam.ServicePrincipal;
import software.amazon.awscdk.services.logs.LogGroup;
import software.amazon.awscdk.services.secretsmanager.ISecret;
import software.constructs.Construct;

/**
 * The two services on ECS Fargate (ADR 0024), built from the same Dockerfile as the test stack:
 * <ul>
 *   <li>api: Javalin behind a public load balancer (WAF in front), scaled on CPU;
 *   <li>worker: outbox dispatcher, queue consumers and scheduled jobs, scaled on pipeline backlog;
 *   <li>migrate: a one-off task (`api migrate`) the deploy pipeline runs before rolling out prod.
 * </ul>
 * Each service has its own task role with only the permissions its code uses.
 */
public final class Services extends Construct {
    public final ApplicationLoadBalancedFargateService api;
    public final FargateService worker;
    public final FargateTaskDefinition migrate;

    /** What the services need from the rest of the stack. */
    public record Dependencies(Network network, Data data, Storage storage, Messaging messaging, Identity identity) {}

    public Services(Construct scope, String id, Deployment d, Dependencies deps) {
        super(scope, id);
        var cluster = Cluster.Builder.create(this, "Cluster").vpc(deps.network().vpc)
                .containerInsightsV2(ContainerInsights.ENHANCED).build();
        var repoRoot = Path.of(d.repoRoot()).toAbsolutePath().normalize().toString();
        var environment = environment(d, deps);
        var secrets = secrets(d, deps);
        var taskSubnets = deps.network().serviceSubnets();
        var publicIp = deps.network().publicServices;

        // ---- api ----
        var apiRole = taskRole("ApiRole");
        api = ApplicationLoadBalancedFargateService.Builder.create(this, "Api")
                .cluster(cluster)
                .cpu(d.services().api().cpu())
                .memoryLimitMiB(d.services().api().memoryMiB())
                .runtimePlatform(ARM64)
                .desiredCount(d.services().api().minTasks())
                .taskSubnets(taskSubnets)
                .assignPublicIp(publicIp)
                .publicLoadBalancer(true)
                .protocol(d.edge().certificateArn().isPresent() ? ApplicationProtocol.HTTPS : ApplicationProtocol.HTTP)
                .certificate(d.edge().certificateArn().map(arn -> Certificate.fromCertificateArn(this, "Cert", arn))
                        .orElse(null))
                .sslPolicy(d.edge().certificateArn().isPresent() ? SslPolicy.RECOMMENDED_TLS : null)
                .redirectHttp(d.edge().certificateArn().isPresent())
                .circuitBreaker(DeploymentCircuitBreaker.builder().enable(true).rollback(true).build())
                .healthCheckGracePeriod(Duration.seconds(60))
                .taskImageOptions(ApplicationLoadBalancedTaskImageOptions.builder()
                        .image(image(d, repoRoot, "api"))
                        .containerName("api")
                        .containerPort(8080)
                        .environment(environment)
                        .secrets(secrets)
                        .taskRole(apiRole)
                        .logDriver(logs("api", d))
                        .build())
                .build();
        api.getTargetGroup().configureHealthCheck(software.amazon.awscdk.services.elasticloadbalancingv2.HealthCheck
                .builder().path("/health/ready").healthyHttpCodes("200").interval(Duration.seconds(15)).build());
        api.getLoadBalancer().logAccessLogs(deps.storage().accessLogs, "alb");
        api.getLoadBalancer().setAttribute("routing.http.drop_invalid_header_fields.enabled", "true");
        api.getService().autoScaleTaskCount(EnableScalingProps.builder()
                        .minCapacity(d.services().api().minTasks()).maxCapacity(d.services().api().maxTasks()).build())
                .scaleOnCpuUtilization("Cpu", CpuUtilizationScalingProps.builder().targetUtilizationPercent(60).build());

        // ---- worker ----
        var workerRole = taskRole("WorkerRole");
        var workerTask = FargateTaskDefinition.Builder.create(this, "WorkerTask")
                .cpu(d.services().worker().cpu()).memoryLimitMiB(d.services().worker().memoryMiB())
                .runtimePlatform(ARM64).taskRole(workerRole).build();
        workerTask.addContainer("worker", ContainerDefinitionOptions.builder()
                .image(image(d, repoRoot, "worker"))
                .environment(environment)
                .secrets(secrets)
                .logging(logs("worker", d))
                .stopTimeout(Duration.seconds(30)) // the worker drains in-flight jobs (shutdown.gracePeriod = 20 s)
                .build());
        worker = FargateService.Builder.create(this, "Worker")
                .cluster(cluster)
                .taskDefinition(workerTask)
                .desiredCount(d.services().worker().minTasks())
                .vpcSubnets(taskSubnets)
                .assignPublicIp(publicIp)
                .circuitBreaker(DeploymentCircuitBreaker.builder().enable(true).rollback(true).build())
                .build();
        var pipelineBacklog = deps.messaging().queues.get("pipeline").metricApproximateNumberOfMessagesVisible();
        var perTask = d.services().workerBacklogPerTask();
        worker.autoScaleTaskCount(EnableScalingProps.builder()
                        .minCapacity(d.services().worker().minTasks()).maxCapacity(d.services().worker().maxTasks()).build())
                .scaleOnMetric("Backlog", software.amazon.awscdk.services.applicationautoscaling.BasicStepScalingPolicyProps
                        .builder()
                        .metric(pipelineBacklog)
                        .scalingSteps(List.of(
                                ScalingInterval.builder().upper(perTask / 4.0).change(-1).build(),
                                ScalingInterval.builder().lower((double) perTask).change(1).build(),
                                ScalingInterval.builder().lower(perTask * 5.0).change(3).build()))
                        .build());

        // ---- migrate (one-off) ----
        migrate = FargateTaskDefinition.Builder.create(this, "MigrateTask")
                .cpu(512).memoryLimitMiB(1024).runtimePlatform(ARM64).taskRole(taskRole("MigrateRole")).build();
        migrate.addContainer("migrate", ContainerDefinitionOptions.builder()
                .image(image(d, repoRoot, "api"))
                .command(List.of("migrate"))
                .environment(environment)
                .secrets(secrets)
                .logging(logs("migrate", d))
                .build());

        // ---- network access ----
        for (var service : List.of(api.getService(), worker)) {
            deps.data().database().getConnections().allowDefaultPortFrom(service,
                    "Postgres from " + service.getNode().getId());
        }
        // The migrate task runs with the API's security group (see docs/runbook.md).

        // Pulling from ECR needs ecr:GetAuthorizationToken, which has no resource-level permissions.
        for (var task : List.of(api.getTaskDefinition(), workerTask, migrate)) {
            if (task.getExecutionRole() != null) {
                Suppressions.wildcards(task.getExecutionRole(), "ecr:GetAuthorizationToken has no resource ARN.");
            }
        }

        grantApi(apiRole, d, deps);
        grantWorker(workerRole, d, deps);
    }

    private static final RuntimePlatform ARM64 = RuntimePlatform.builder()
            .cpuArchitecture(CpuArchitecture.ARM64).operatingSystemFamily(OperatingSystemFamily.LINUX).build();

    private static ContainerImage image(Deployment d, String repoRoot, String target) {
        var prebuilt = target.equals("api") ? d.images().api() : d.images().worker();
        if (prebuilt.isPresent()) return ContainerImage.fromRegistry(prebuilt.get());
        // The build context is filtered by the repository's .dockerignore, as in Docker Compose.
        return ContainerImage.fromAsset(repoRoot, AssetImageProps.builder()
                .file("backend/Dockerfile").target(target).platform(Platform.LINUX_ARM64).build());
    }

    private Role taskRole(String id) {
        var role = Role.Builder.create(this, id).assumedBy(new ServicePrincipal("ecs-tasks.amazonaws.com")).build();
        Suppressions.taskRole(role);
        return role;
    }

    private LogDriver logs(String stream, Deployment d) {
        var group = LogGroup.Builder.create(this, stream + "-logs").retention(d.services().logRetention()).build();
        return LogDriver.awsLogs(AwsLogDriverProps.builder().logGroup(group).streamPrefix(stream).build());
    }

    // ---- configuration handed to the app (application.conf reads these variables) ----------------

    private static Map<String, String> environment(Deployment d, Dependencies deps) {
        var env = new LinkedHashMap<String, String>();
        env.put("SAKSHAM_ENV", d.name());
        env.put("DB_URL", deps.data().jdbcUrl());
        env.put("MEDIA_BUCKET", deps.storage().media.getBucketName());
        env.put("AUDIT_BUCKET", deps.storage().audit.getBucketName());
        deps.messaging().queues.forEach((topic, queue) -> env.put(topic.toUpperCase(java.util.Locale.ROOT) + "_QUEUE_URL",
                queue.getQueueUrl()));
        env.put("COGNITO_USER_POOL_ID", deps.identity().userPool.getUserPoolId());
        env.put("COGNITO_CLIENT_ID", deps.identity().client.getUserPoolClientId());
        var ai = d.app().ai();
        env.put("AI_SPEECH_VIDEO", ai.speechVideo());
        env.put("AI_SPEECH_VOICE", ai.speechVoice());
        env.put("AI_TRANSLATION_PROVIDER", ai.translation());
        env.put("AI_LLM_PROVIDER", ai.llm());
        env.put("AI_MODERATION_PROVIDER", ai.moderation());
        env.put("AI_DETECTION_PROVIDER", ai.detection());
        ai.bedrockModelId().ifPresent(v -> env.put("BEDROCK_MODEL_ID", v));
        env.put("AUTH_PROVIDER", d.app().auth().provider());
        if (!d.app().auth().testerPhones().isEmpty()) env.put("TESTER_PHONES", d.app().auth().testerPhones());
        ai.bhashiniComputeUrl().ifPresent(v -> env.put("BHASHINI_COMPUTE_URL", v));
        ai.bhashiniAsrServiceId().ifPresent(v -> env.put("BHASHINI_ASR_SERVICE_ID", v));
        d.app().notifications().iosPlatformArn().ifPresent(v -> env.put("SNS_IOS_PLATFORM_ARN", v));
        d.app().notifications().androidPlatformArn().ifPresent(v -> env.put("SNS_ANDROID_PLATFORM_ARN", v));
        return env;
    }

    /**
     * Secrets are injected by ECS from Secrets Manager, never written into the task definition.
     * Values only an operator has (tester sign-in code and signing secret, third-party API keys) live
     * in {@code saksham/<env>/app}, created from backend/.env by scripts/sync-secrets.sh, so
     * CloudFormation never holds or overwrites them.
     */
    private Map<String, Secret> secrets(Deployment d, Dependencies deps) {
        var dbSecret = deps.data().secret();
        var secrets = new LinkedHashMap<String, Secret>();
        secrets.put("DB_USER", Secret.fromSecretsManager(dbSecret, "username"));
        secrets.put("DB_PASSWORD", Secret.fromSecretsManager(dbSecret, "password"));
        var keys = new java.util.ArrayList<String>();
        if (d.app().ai().uses("sarvam")) keys.add("SARVAM_API_KEY");
        if (d.app().ai().uses("bhashini")) keys.add("BHASHINI_API_KEY");
        if (d.app().ai().uses("wisprflow")) keys.add("WISPRFLOW_API_KEY");
        if (d.app().auth().provider().equals("testers")) {
            keys.add("LOCAL_TOKEN_SECRET");
            keys.add("LOCAL_OTP_CODE");
        }
        if (!keys.isEmpty()) {
            ISecret providers = software.amazon.awscdk.services.secretsmanager.Secret.fromSecretNameV2(this, "AppSecret",
                    "saksham/" + d.name() + "/app");
            keys.forEach(key -> secrets.put(key, Secret.fromSecretsManager(providers, key)));
        }
        return secrets;
    }

    // ---- least-privilege task roles ---------------------------------------------------------------

    /** API: pre-signs media uploads, checks the bucket for readiness, registers push devices. */
    private static void grantApi(Role role, Deployment d, Dependencies deps) {
        deps.storage().media.grantReadWrite(role);
        role.addToPolicy(PolicyStatement.Builder.create()
                .actions(List.of("sns:CreatePlatformEndpoint"))
                .resources(List.of(arn(d, "sns", "app/*"))).build());
        grantMetrics(role);
    }

    /** Worker: media and exports, audit export, all queues, AI, push delivery. */
    private static void grantWorker(Role role, Deployment d, Dependencies deps) {
        deps.storage().media.grantReadWrite(role);
        deps.storage().audit.grantPut(role);
        deps.messaging().queues.values().forEach(q -> {
            q.grantSendMessages(role);
            q.grantConsumeMessages(role);
        });
        if (d.app().ai().llm().equals("bedrock")) {
            role.addToPolicy(PolicyStatement.Builder.create()
                    .actions(List.of("bedrock:InvokeModel"))
                    .resources(bedrockResources(d)).build());
        }
        if (d.app().ai().uses("transcribe")) {
            // Transcribe reads the clip from, and writes its result to, the media bucket (role access).
            role.addToPolicy(PolicyStatement.Builder.create()
                    .actions(List.of("transcribe:StartTranscriptionJob", "transcribe:GetTranscriptionJob"))
                    .resources(List.of("*")).build());
        }
        if (d.app().ai().translation().equals("amazon")) {
            role.addToPolicy(PolicyStatement.Builder.create()
                    .actions(List.of("translate:TranslateText")).resources(List.of("*")).build());
        }
        if (d.app().ai().uses("rekognition")) {
            // Image moderation and identification on bytes; these actions have no resource ARNs.
            role.addToPolicy(PolicyStatement.Builder.create()
                    .actions(List.of("rekognition:DetectModerationLabels", "rekognition:DetectLabels"))
                    .resources(List.of("*")).build());
        }
        role.addToPolicy(PolicyStatement.Builder.create()
                .actions(List.of("sns:Publish"))
                .resources(List.of(arn(d, "sns", "endpoint/*"))).build());
        grantMetrics(role);
    }

    /**
     * In-region models by default (ADR 0011). A cross-region inference profile ({@code apac.…},
     * approved by the product owner for beta drafting, ADR 0026) also needs the model in each
     * region the profile may route to.
     */
    private static List<String> bedrockResources(Deployment d) {
        var model = d.app().ai().bedrockModelId().orElseThrow();
        var profile = model.matches("^(apac|global|us|eu)\\..*");
        if (!profile) return List.of("arn:aws:bedrock:" + d.region() + "::foundation-model/" + model);
        var base = model.substring(model.indexOf('.') + 1);
        return List.of(arn(d, "bedrock", "inference-profile/" + model), "arn:aws:bedrock:*::foundation-model/" + base);
    }

    private static void grantMetrics(Role role) {
        role.addToPolicy(PolicyStatement.Builder.create()
                .actions(List.of("cloudwatch:PutMetricData"))
                .resources(List.of("*")) // PutMetricData has no resource ARNs; scoped by namespace instead
                .conditions(Map.of("StringEquals", Map.of("cloudwatch:namespace", "Saksham")))
                .build());
    }

    private static String arn(Deployment d, String service, String resource) {
        return "arn:aws:" + service + ":" + d.region() + ":" + d.account() + ":" + resource;
    }
}
