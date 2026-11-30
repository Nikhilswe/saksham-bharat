package in.sakshambharat.infra;

import java.util.List;
import software.amazon.awscdk.services.ec2.FlowLogDestination;
import software.amazon.awscdk.services.ec2.FlowLogOptions;
import software.amazon.awscdk.services.ec2.GatewayVpcEndpointAwsService;
import software.amazon.awscdk.services.ec2.GatewayVpcEndpointOptions;
import software.amazon.awscdk.services.ec2.IpAddresses;
import software.amazon.awscdk.services.ec2.SubnetConfiguration;
import software.amazon.awscdk.services.ec2.SubnetType;
import software.amazon.awscdk.services.ec2.Vpc;
import software.amazon.awscdk.services.logs.LogGroup;
import software.constructs.Construct;

/**
 * The VPC: public subnets for the load balancer, isolated subnets for the database (no route to
 * the internet), and the services either in private subnets behind NAT (prod) or, with no NAT
 * gateways, in the public subnets with public IPs and no inbound access except from the load
 * balancer (beta: NAT is the largest fixed cost). Flow logs go to CloudWatch.
 */
public final class Network extends Construct {
    public final Vpc vpc;
    /** True when services run in public subnets (no NAT gateways). */
    public final boolean publicServices;

    public Network(Construct scope, String id, Deployment d) {
        super(scope, id);
        publicServices = publicServicesFor(d);
        var flowLogs = LogGroup.Builder.create(this, "FlowLogs").retention(d.services().logRetention()).build();
        vpc = Vpc.Builder.create(this, "Vpc")
                .ipAddresses(IpAddresses.cidr("10.40.0.0/16"))
                .maxAzs(d.network().maxAzs())
                .natGateways(d.network().natGateways())
                .subnetConfiguration(publicServicesFor(d)
                        ? List.of(subnet("public", SubnetType.PUBLIC), subnet("data", SubnetType.PRIVATE_ISOLATED))
                        : List.of(subnet("public", SubnetType.PUBLIC), subnet("services", SubnetType.PRIVATE_WITH_EGRESS),
                                subnet("data", SubnetType.PRIVATE_ISOLATED)))
                // S3 traffic (media uploads, exports, audit) stays on the AWS network and skips NAT charges.
                .gatewayEndpoints(java.util.Map.of("S3",
                        GatewayVpcEndpointOptions.builder().service(GatewayVpcEndpointAwsService.S3).build()))
                .flowLogs(java.util.Map.of("All",
                        FlowLogOptions.builder().destination(FlowLogDestination.toCloudWatchLogs(flowLogs)).build()))
                .build();
    }

    private static boolean publicServicesFor(Deployment d) {
        return d.network().natGateways() == 0;
    }

    /** Where the services' tasks run. */
    public software.amazon.awscdk.services.ec2.SubnetSelection serviceSubnets() {
        return software.amazon.awscdk.services.ec2.SubnetSelection.builder()
                .subnetType(publicServices ? SubnetType.PUBLIC : SubnetType.PRIVATE_WITH_EGRESS).build();
    }

    private static SubnetConfiguration subnet(String name, SubnetType type) {
        return SubnetConfiguration.builder().name(name).subnetType(type).cidrMask(22).build();
    }
}
