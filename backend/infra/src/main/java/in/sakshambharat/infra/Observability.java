package in.sakshambharat.infra;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.services.cloudwatch.Alarm;
import software.amazon.awscdk.services.cloudwatch.ComparisonOperator;
import software.amazon.awscdk.services.cloudwatch.Dashboard;
import software.amazon.awscdk.services.cloudwatch.GraphWidget;
import software.amazon.awscdk.services.cloudwatch.IMetric;
import software.amazon.awscdk.services.cloudwatch.IWidget;
import software.amazon.awscdk.services.cloudwatch.MathExpression;
import software.amazon.awscdk.services.cloudwatch.MetricOptions;
import software.amazon.awscdk.services.cloudwatch.TreatMissingData;
import software.amazon.awscdk.services.cloudwatch.actions.SnsAction;
import software.amazon.awscdk.services.iam.PolicyStatement;
import software.amazon.awscdk.services.iam.ServicePrincipal;
import software.amazon.awscdk.services.kms.Key;
import software.amazon.awscdk.services.sns.Topic;
import software.amazon.awscdk.services.sns.subscriptions.EmailSubscription;
import software.constructs.Construct;

/**
 * Alarms and the dashboard for ADR 0025: every SLO, the AI-quality signals and the operational
 * failure modes, routed to one encrypted SNS topic (with an email subscription if configured).
 *
 * <p>App metrics come from Micrometer with several dimensions (env, service, route, provider, …).
 * CloudWatch metric math needs exact dimensions, so app-metric alarms use Metrics Insights queries,
 * which aggregate across them. Micrometer publishes counters as {@code <name>.count}, gauges as
 * {@code <name>.value} and timer percentiles as {@code <name>.percentile.value} with a
 * {@code phi} dimension, in milliseconds.
 */
public final class Observability extends Construct {
    public final Topic alarms;
    private final Deployment d;
    private final SnsAction notify;
    private final List<IWidget> widgets = new ArrayList<>();

    public Observability(Construct scope, String id, Deployment d, Services services, Messaging messaging) {
        super(scope, id);
        this.d = d;
        var key = Key.Builder.create(this, "AlarmsKey").enableKeyRotation(true).build();
        key.addToResourcePolicy(PolicyStatement.Builder.create()
                .principals(List.of(new ServicePrincipal("cloudwatch.amazonaws.com")))
                .actions(List.of("kms:Decrypt", "kms:GenerateDataKey*")).resources(List.of("*")).build());
        alarms = Topic.Builder.create(this, "Alarms").masterKey(key).enforceSsl(true).build();
        d.alarms().email().ifPresent(email -> alarms.addSubscription(new EmailSubscription(email)));
        notify = new SnsAction(alarms);
        var a = d.alarms();

        // ---- SLOs ----
        var alb = services.api.getLoadBalancer();
        alarm("ApiLatencyP95", "API p95 latency above SLO", alb.getMetrics().targetResponseTime(
                        MetricOptions.builder().statistic("p95").period(Duration.minutes(5)).build()),
                a.apiP95Seconds(), 3);
        var errors = new MathExpression(software.amazon.awscdk.services.cloudwatch.MathExpressionProps.builder()
                .expression("100 * errors / MAX([requests, 1])")
                .usingMetrics(Map.of(
                        "errors", alb.getMetrics().httpCodeTarget(
                                software.amazon.awscdk.services.elasticloadbalancingv2.HttpCodeTarget.TARGET_5XX_COUNT,
                                MetricOptions.builder().statistic("Sum").build()),
                        "requests", alb.getMetrics().requestCount(MetricOptions.builder().statistic("Sum").build())))
                .label("API 5xx %").period(Duration.minutes(5)).build());
        alarm("Api5xxRate", "API 5xx rate above threshold", errors, a.api5xxPercent(), 3);
        alarm("DraftReadyP95", "Draft-ready p95 above 60 s SLO",
                insights("MAX", "saksham.pipeline.draft_ready_latency.percentile.value", "phi = '0.95'", 5),
                a.draftReadyP95Seconds() * 1000, 3);

        // ---- operations ----
        alarm("OutboxStuck", "Events waiting in the outbox (drafting, filing or pushes stuck)",
                insights("MAX", "saksham.outbox.oldest_age_seconds.value", null, 5), a.outboxOldestAgeSeconds(), 2);
        messaging.deadLetters.forEach((topic, dlq) -> alarm("DeadLetters-" + topic,
                "Messages in the " + topic + " dead-letter queue",
                dlq.metricApproximateNumberOfMessagesVisible(MetricOptions.builder().statistic("Max").build()), 0, 1));

        // ---- AI quality (per hour) ----
        alarm("Hallucinations", "Drafts flagged for numbers the citizen never said",
                insights("SUM", "saksham.ai.hallucination.flagged.count", null, 60), a.hallucinationsPerHour(), 1);
        alarm("AiFailures", "AI provider calls failing",
                insights("SUM", "saksham.ai.call.count", "outcome = 'failed'", 60), a.aiFailuresPerHour(), 1);
        alarm("SpeechFallbacks", "Primary speech provider failing over",
                insights("SUM", "saksham.ai.speech_fallback.count", null, 60), a.speechFallbacksPerHour(), 1);
        alarm("RejectedAiOutput", "AI output failing validation",
                insights("SUM", "saksham.ai.output_rejected.count", null, 60), a.rejectedOutputsPerHour(), 1);

        // ---- dashboard: the alarms plus the funnel and draft accuracy ----
        widgets.add(graph("Complaints created", insights("SUM", "saksham.complaint.created.count", null, 60)));
        widgets.add(graph("Drafts submitted unedited vs edited",
                insights("SUM", "saksham.draft.submitted.count", null, 60, "GROUP BY edited")));
        widgets.add(graph("Fields citizens correct",
                insights("SUM", "saksham.draft.edited_field.count", null, 60, "GROUP BY field")));
        widgets.add(graph("Filing outcomes", insights("SUM", "saksham.filing.outcome.count", null, 60, "GROUP BY outcome")));
        widgets.add(graph("SLA breaches", insights("SUM", "saksham.sla.breached.count", null, 60, "GROUP BY priority")));
        Dashboard.Builder.create(this, "Dashboard").dashboardName("Saksham-" + d.name())
                .widgets(List.of(widgets)).build();
    }

    /** A Metrics Insights query over the Saksham namespace for this environment. */
    private MathExpression insights(String agg, String metric, String filter, int periodMinutes) {
        return insights(agg, metric, filter, periodMinutes, "");
    }

    private MathExpression insights(String agg, String metric, String filter, int periodMinutes, String suffix) {
        var where = "env = '" + d.name() + "'" + (filter == null ? "" : " AND " + filter);
        var sql = "SELECT " + agg + "(\"" + metric + "\") FROM \"Saksham\" WHERE " + where
                + (suffix.isEmpty() ? "" : " " + suffix);
        return new MathExpression(software.amazon.awscdk.services.cloudwatch.MathExpressionProps.builder()
                .expression(sql).label(metric).period(Duration.minutes(periodMinutes)).build());
    }

    private void alarm(String id, String description, IMetric metric, double threshold, int periods) {
        var alarm = Alarm.Builder.create(this, id)
                .alarmDescription(description + " (Saksham " + d.name() + ", ADR 0025)")
                .metric(metric)
                .threshold(threshold)
                .comparisonOperator(ComparisonOperator.GREATER_THAN_THRESHOLD)
                .evaluationPeriods(periods)
                .treatMissingData(TreatMissingData.NOT_BREACHING)
                .build();
        alarm.addAlarmAction(notify);
        alarm.addOkAction(notify);
        widgets.add(graph(description, metric));
    }

    private static GraphWidget graph(String title, IMetric metric) {
        return GraphWidget.Builder.create().title(title).left(List.of(metric)).width(12).build();
    }
}
