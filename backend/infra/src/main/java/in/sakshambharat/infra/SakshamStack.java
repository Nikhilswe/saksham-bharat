package in.sakshambharat.infra;

import software.amazon.awscdk.CfnOutput;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.StackProps;
import software.amazon.awscdk.Tags;
import software.constructs.Construct;

/**
 * Everything Saksham runs on in one account and region. One stack per environment keeps the
 * wiring explicit (no cross-stack exports); each concern is its own construct.
 */
public final class SakshamStack extends Stack {
    public final Network network;
    public final Storage storage;
    public final Messaging messaging;
    public final Identity identity;
    public final Data data;
    public final Services services;
    public final Observability observability;
    public final Web web;

    public SakshamStack(Construct scope, Deployment d) {
        super(scope, "Saksham-" + d.name(), StackProps.builder()
                .env(Environment.builder().account(d.account()).region(d.region()).build())
                .description("Saksham " + d.name() + " (ADR 0024)")
                .terminationProtection(true)
                .build());
        Tags.of(this).add("project", "saksham");
        Tags.of(this).add("environment", d.name());

        network = new Network(this, "Network", d);
        storage = new Storage(this, "Storage", d);
        messaging = new Messaging(this, "Messaging", d);
        identity = new Identity(this, "Identity", d);
        data = new Data(this, "Data", d, network.vpc);
        services = new Services(this, "Services", d,
                new Services.Dependencies(network, data, storage, messaging, identity));
        if (d.edge().waf()) new Waf(this, "Waf", d, services.api.getLoadBalancer().getLoadBalancerArn());
        observability = new Observability(this, "Observability", d, services, messaging);
        web = new Web(this, "Web", services.api.getLoadBalancer(), storage);
        Suppressions.apply(this);
        // CDK's log-retention custom resource (for the Aurora log group) manages any log group's retention.
        getNode().getChildren().stream().filter(c -> c.getNode().getId().startsWith("LogRetention"))
                .forEach(c -> Suppressions.wildcards(c, "CDK's log-retention function sets retention on log groups."));

        output("ApiUrl", (d.edge().certificateArn().isPresent() ? "https://" : "http://")
                + services.api.getLoadBalancer().getLoadBalancerDnsName());
        Web.outputs(web).forEach(this::output);
        output("UserPoolId", identity.userPool.getUserPoolId());
        output("UserPoolClientId", identity.client.getUserPoolClientId());
        output("MigrateTaskDefinition", services.migrate.getTaskDefinitionArn());
        output("ClusterName", services.worker.getCluster().getClusterName());
        // Network settings for one-off tasks (`aws ecs run-task` for migrations): they run in the
        // services subnets with the API's security group, which may reach the database.
        output("ServiceSubnets", String.join(",", network.vpc.getPrivateSubnets().stream()
                .map(subnet -> subnet.getSubnetId()).toList()));
        output("ApiSecurityGroup", services.api.getService().getConnections().getSecurityGroups().getFirst()
                .getSecurityGroupId());
        output("AlarmTopic", observability.alarms.getTopicArn());
    }

    private void output(String id, String value) {
        CfnOutput.Builder.create(this, id).value(value).build();
    }
}
