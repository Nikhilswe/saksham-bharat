package in.sakshambharat.adapters.aws;

import in.sakshambharat.platform.config.AppConfig;
import java.net.URI;
import java.util.Optional;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.AwsCredentialsProvider;
import software.amazon.awssdk.auth.credentials.DefaultCredentialsProvider;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.awscore.client.builder.AwsClientBuilder;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.S3Configuration;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.services.sns.SnsClient;
import software.amazon.awssdk.services.sqs.SqsClient;

/**
 * Builds AWS SDK clients from config. In beta/prod they use the ECS task role and real
 * endpoints. In test, endpoints point at the emulators, which accept any static credentials.
 */
public final class AwsClients {
    private final AppConfig.Aws config;

    public AwsClients(AppConfig.Aws config) {
        this.config = config;
    }

    public S3Client s3() {
        return configure(S3Client.builder(), config.s3Endpoint())
                .serviceConfiguration(S3Configuration.builder().pathStyleAccessEnabled(config.s3PathStyle()).build())
                .build();
    }

    public S3Presigner s3Presigner() {
        var builder = S3Presigner.builder().region(Region.of(config.region())).credentialsProvider(credentials())
                .serviceConfiguration(S3Configuration.builder().pathStyleAccessEnabled(config.s3PathStyle()).build());
        // Upload URLs are used by the app, so they're signed for the address the app can reach.
        config.s3PublicEndpoint().or(config::s3Endpoint).ifPresent(builder::endpointOverride);
        return builder.build();
    }

    public SqsClient sqs() {
        return configure(SqsClient.builder(), config.sqsEndpoint()).build();
    }

    public SnsClient sns() {
        return configure(SnsClient.builder(), config.snsEndpoint()).build();
    }

    private <B extends AwsClientBuilder<B, ?>> B configure(B builder, Optional<URI> endpoint) {
        builder.region(Region.of(config.region())).credentialsProvider(credentials());
        endpoint.ifPresent(builder::endpointOverride);
        return builder;
    }

    /** Emulators need some credentials; real AWS uses the task role via the default chain. */
    private AwsCredentialsProvider credentials() {
        var usesEmulator = config.s3Endpoint().isPresent() || config.sqsEndpoint().isPresent();
        return usesEmulator ? StaticCredentialsProvider.create(AwsBasicCredentials.create("local", "local"))
                : DefaultCredentialsProvider.builder().build();
    }
}
