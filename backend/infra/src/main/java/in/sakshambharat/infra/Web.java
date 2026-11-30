package in.sakshambharat.infra;

import java.util.List;
import java.util.Map;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.RemovalPolicy;
import software.amazon.awscdk.services.cloudfront.AllowedMethods;
import software.amazon.awscdk.services.cloudfront.BehaviorOptions;
import software.amazon.awscdk.services.cloudfront.CachePolicy;
import software.amazon.awscdk.services.cloudfront.Distribution;
import software.amazon.awscdk.services.cloudfront.Function;
import software.amazon.awscdk.services.cloudfront.FunctionCode;
import software.amazon.awscdk.services.cloudfront.FunctionEventType;
import software.amazon.awscdk.services.cloudfront.FunctionAssociation;
import software.amazon.awscdk.services.cloudfront.FunctionRuntime;
import software.amazon.awscdk.services.cloudfront.HttpVersion;
import software.amazon.awscdk.services.cloudfront.OriginProtocolPolicy;
import software.amazon.awscdk.services.cloudfront.OriginRequestPolicy;
import software.amazon.awscdk.services.cloudfront.PriceClass;
import software.amazon.awscdk.services.cloudfront.ResponseHeadersPolicy;
import software.amazon.awscdk.services.cloudfront.ViewerProtocolPolicy;
import software.amazon.awscdk.services.cloudfront.origins.LoadBalancerV2Origin;
import software.amazon.awscdk.services.cloudfront.origins.LoadBalancerV2OriginProps;
import software.amazon.awscdk.services.cloudfront.origins.S3BucketOrigin;
import software.amazon.awscdk.services.elasticloadbalancingv2.IApplicationLoadBalancer;
import software.amazon.awscdk.services.s3.BlockPublicAccess;
import software.amazon.awscdk.services.s3.Bucket;
import software.amazon.awscdk.services.s3.BucketEncryption;
import software.amazon.awscdk.services.s3.CorsRule;
import software.amazon.awscdk.services.s3.HttpMethods;
import software.constructs.Construct;

/**
 * One HTTPS address for the web app and the API (CloudFront's default domain, so no certificate
 * or domain is needed): the web build from a private S3 bucket, and {@code /v1/*}, {@code /health/*}
 * and the API docs forwarded uncached to the load balancer. The mobile apps use the same address.
 */
public final class Web extends Construct {
    /** API paths, forwarded to the load balancer. */
    static final List<String> API_PATHS = List.of("/v1/*", "/health/*", "/openapi.json", "/docs*");

    public final Bucket site;
    public final Distribution distribution;

    public Web(Construct scope, String id, IApplicationLoadBalancer loadBalancer, Storage storage) {
        super(scope, id);
        site = Bucket.Builder.create(this, "Site")
                .encryption(BucketEncryption.S3_MANAGED)
                .blockPublicAccess(BlockPublicAccess.BLOCK_ALL)
                .enforceSsl(true)
                .serverAccessLogsBucket(storage.accessLogs)
                .serverAccessLogsPrefix("site/")
                .removalPolicy(RemovalPolicy.RETAIN)
                .build();

        // Single-page app: paths without a file extension get index.html. Only on the site
        // behaviour, so API errors (e.g. a real 404) are never replaced by the web page.
        var spaRouting = Function.Builder.create(this, "SpaRouting")
                .runtime(FunctionRuntime.JS_2_0)
                .code(FunctionCode.fromInline("""
                        function handler(event) {
                          var request = event.request;
                          if (!request.uri.includes('.')) request.uri = '/index.html';
                          return request;
                        }"""))
                .build();

        var api = BehaviorOptions.builder()
                .origin(new LoadBalancerV2Origin(loadBalancer, LoadBalancerV2OriginProps.builder()
                        .protocolPolicy(OriginProtocolPolicy.HTTP_ONLY)
                        .readTimeout(Duration.seconds(60)).build()))
                .viewerProtocolPolicy(ViewerProtocolPolicy.HTTPS_ONLY)
                .allowedMethods(AllowedMethods.ALLOW_ALL)
                .cachePolicy(CachePolicy.CACHING_DISABLED)
                .originRequestPolicy(OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER)
                .build();
        var apiBehaviours = new java.util.LinkedHashMap<String, BehaviorOptions>();
        API_PATHS.forEach(path -> apiBehaviours.put(path, api));

        distribution = Distribution.Builder.create(this, "Distribution")
                .comment("Saksham web app and API")
                .defaultBehavior(BehaviorOptions.builder()
                        .origin(S3BucketOrigin.withOriginAccessControl(site))
                        .viewerProtocolPolicy(ViewerProtocolPolicy.REDIRECT_TO_HTTPS)
                        .cachePolicy(CachePolicy.CACHING_OPTIMIZED)
                        .responseHeadersPolicy(ResponseHeadersPolicy.SECURITY_HEADERS)
                        .functionAssociations(List.of(FunctionAssociation.builder()
                                .function(spaRouting).eventType(FunctionEventType.VIEWER_REQUEST).build()))
                        .build())
                .additionalBehaviors(apiBehaviours)
                .defaultRootObject("index.html")
                .httpVersion(HttpVersion.HTTP2_AND_3)
                .priceClass(PriceClass.PRICE_CLASS_200) // includes India edge locations
                .enableLogging(true)
                .logBucket(storage.accessLogs)
                .logFilePrefix("cloudfront/")
                .build();

        Suppressions.distribution(distribution);

        // Browsers upload media straight to S3 with pre-signed URLs; allow it from this site only,
        // and expose ETag, which completing a multipart upload needs.
        storage.media.addCorsRule(CorsRule.builder()
                .allowedMethods(List.of(HttpMethods.PUT))
                .allowedOrigins(List.of("https://" + distribution.getDistributionDomainName()))
                .allowedHeaders(List.of("*"))
                .exposedHeaders(List.of("ETag"))
                .maxAge(3000)
                .build());
    }

    static Map<String, String> outputs(Web web) {
        return Map.of("WebUrl", "https://" + web.distribution.getDistributionDomainName(),
                "WebBucket", web.site.getBucketName(),
                "WebDistributionId", web.distribution.getDistributionId());
    }
}
