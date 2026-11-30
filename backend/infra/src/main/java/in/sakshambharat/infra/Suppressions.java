package in.sakshambharat.infra;

import software.amazon.awscdk.Acknowledgment;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.Validations;

/**
 * cdk-nag findings acknowledged on purpose, each with its reason. Anything not listed here fails
 * synth, so a new finding has to be fixed or argued for in review.
 */
final class Suppressions {
    private Suppressions() {}

    static void apply(Stack stack) {
        Validations.of(stack).acknowledge(
                rule("AwsSolutions-ECS2", "Environment variables hold only non-secret configuration (resource names, "
                        + "provider choices); secrets are injected from Secrets Manager."),
                rule("AwsSolutions-SMG4", "Rotating the database secret would invalidate pooled connections until "
                        + "tasks restart; rotation is planned together with RDS IAM authentication (runbook)."),
                rule("AwsSolutions-COG2", "Sign-in is a one-time SMS code to the phone; a second factor would add an "
                        + "SMS without adding a separate factor."),
                rule("AwsSolutions-COG8", "Cognito Plus (threat protection) is a paid feature plan awaiting the product "
                        + "owner's approval."),
                rule("AwsSolutions-IAM4[Policy::arn:<AWS::Partition>:iam::aws:policy/service-role/"
                        + "AWSBackupServiceRolePolicyForBackup]", "AWS Backup's own service-role policy, attached by "
                        + "CDK to the backup selection role."),
                rule("AwsSolutions-IAM4[Policy::arn:<AWS::Partition>:iam::aws:policy/service-role/"
                        + "AWSLambdaBasicExecutionRole]", "CDK's internal log-retention function only writes its own "
                        + "logs."),
                rule("AwsSolutions-S1", "The access-log bucket is the destination for server access logs and can't "
                        + "log to itself."),
                rule("AwsSolutions-EC23", "The public load balancer accepts HTTP(S) from the internet by design; WAF "
                        + "and the rate limit sit in front of it."),
                rule("AwsSolutions-RDS6", "IAM authentication is enabled; the app currently connects with the "
                        + "generated secret (see SMG4)."),
                rule("AwsSolutions-L1", "Lambda functions are CDK-internal custom resources whose runtime CDK "
                        + "manages."));
    }

    /**
     * Task roles only: wildcards from CDK grant helpers scoped to one bucket or queue (object
     * keys), SNS apps/endpoints in this account, and PutMetricData (no resource ARNs; restricted
     * to the Saksham namespace). Attached per role, so a wildcard anywhere else still fails synth.
     */
    static void taskRole(software.constructs.IConstruct role) {
        wildcards(role, "Grant-helper wildcards scoped to this stack's buckets and queues, SNS apps/endpoints in "
                + "this account, and namespaced PutMetricData.");
    }

    /** Acknowledges every IAM5 (wildcard) finding on one construct and its children. */
    static void wildcards(software.constructs.IConstruct scope, String reason) {
        // cdk-nag matches a base rule ID against granular findings only in its unqualified form.
        Validations.of(scope).acknowledge(Acknowledgment.builder().id("AwsSolutions-IAM5").reason(reason).build());
    }

    /** The CloudFront distribution in front of the web app and API (see Web). */
    static void distribution(software.constructs.IConstruct distribution) {
        Validations.of(distribution).acknowledge(
                rule("AwsSolutions-CFR1", "Open worldwide on purpose: citizens may report from outside India."),
                rule("AwsSolutions-CFR2", "No WAF on CloudFront yet (cost); the API applies its own rate limits."),
                rule("AwsSolutions-CFR4", "The default *.cloudfront.net certificate fixes the TLS floor; a custom "
                        + "domain with TLSv1.2_2021 lifts it."),
                rule("AwsSolutions-CFR5", "CloudFront reaches the load balancer over HTTP until it has a certificate "
                        + "(no domain yet); viewers always use HTTPS."));
    }

    /** The single small database instance used in beta (cost). */
    static void betaDatabase(software.constructs.IConstruct instance) {
        Validations.of(instance).acknowledge(
                rule("AwsSolutions-RDS3", "Single-AZ in beta for cost; prod runs Aurora across AZs."),
                rule("AwsSolutions-RDS11", "Default port: the database is only reachable from the services' "
                        + "security groups in isolated subnets."));
    }

    private static Acknowledgment rule(String id, String reason) {
        return Acknowledgment.builder().id("AwsSolutions::" + id).reason(reason).build();
    }
}
