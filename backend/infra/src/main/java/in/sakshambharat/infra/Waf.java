package in.sakshambharat.infra;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import software.amazon.awscdk.services.wafv2.CfnWebACL;
import software.amazon.awscdk.services.wafv2.CfnWebACLAssociation;
import software.constructs.Construct;

/**
 * AWS WAF on the API's load balancer: AWS managed rules (common exploits, known bad inputs, IP
 * reputation) and a per-IP rate limit. Large bodies never reach the API (media goes straight to
 * S3), so the common rule set runs unmodified.
 */
public final class Waf extends Construct {
    public Waf(Construct scope, String id, Deployment d, String loadBalancerArn) {
        super(scope, id);
        var rules = new ArrayList<CfnWebACL.RuleProperty>();
        rules.add(CfnWebACL.RuleProperty.builder()
                .name("rate-limit-per-ip").priority(0)
                .statement(CfnWebACL.StatementProperty.builder().rateBasedStatement(
                        CfnWebACL.RateBasedStatementProperty.builder()
                                .limit(d.edge().rateLimitPer5Minutes()).aggregateKeyType("IP").build()).build())
                .action(CfnWebACL.RuleActionProperty.builder().block(CfnWebACL.BlockActionProperty.builder().build())
                        .build())
                .visibilityConfig(visibility("rate-limit-per-ip"))
                .build());
        var managed = List.of("AWSManagedRulesCommonRuleSet", "AWSManagedRulesKnownBadInputsRuleSet",
                "AWSManagedRulesAmazonIpReputationList");
        for (int i = 0; i < managed.size(); i++) {
            var name = managed.get(i);
            rules.add(CfnWebACL.RuleProperty.builder()
                    .name(name).priority(i + 1)
                    .statement(CfnWebACL.StatementProperty.builder().managedRuleGroupStatement(
                            CfnWebACL.ManagedRuleGroupStatementProperty.builder().vendorName("AWS").name(name).build())
                            .build())
                    .overrideAction(CfnWebACL.OverrideActionProperty.builder().none(Map.of()).build())
                    .visibilityConfig(visibility(name))
                    .build());
        }
        var acl = CfnWebACL.Builder.create(this, "Acl")
                .scope("REGIONAL")
                .defaultAction(CfnWebACL.DefaultActionProperty.builder()
                        .allow(CfnWebACL.AllowActionProperty.builder().build()).build())
                .visibilityConfig(visibility("saksham-" + d.name()))
                .rules(List.copyOf(rules))
                .build();
        CfnWebACLAssociation.Builder.create(this, "Association")
                .resourceArn(loadBalancerArn).webAclArn(acl.getAttrArn()).build();
    }

    private static CfnWebACL.VisibilityConfigProperty visibility(String metric) {
        return CfnWebACL.VisibilityConfigProperty.builder()
                .metricName(metric).cloudWatchMetricsEnabled(true).sampledRequestsEnabled(true).build();
    }
}
