package in.sakshambharat.api.routes;

import static in.sakshambharat.api.dto.Requests.required;

import com.google.inject.Inject;
import in.sakshambharat.api.dto.Requests;
import in.sakshambharat.api.dto.Responses;
import in.sakshambharat.api.http.Headers;
import in.sakshambharat.api.http.Reply;
import in.sakshambharat.api.http.RouteGroup;
import in.sakshambharat.api.http.Router;
import in.sakshambharat.application.billing.HandleBillingWebhook;
import in.sakshambharat.application.filing.FileComplaint;
import in.sakshambharat.application.filing.TrackComplaints;
import in.sakshambharat.domain.complaint.ComplaintStatus;
import in.sakshambharat.domain.error.DomainException;
import in.sakshambharat.domain.port.ComplaintRepository;
import in.sakshambharat.domain.port.PortalAdapter.PortalState;
import in.sakshambharat.domain.user.Role;
import java.nio.charset.StandardCharsets;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Ops endpoints for portals without automation (ADR 0019) and the payment webhook (ADR 0020).
 * Ops endpoints require the {@code ops_agent} role.
 */
public final class OpsRoutes implements RouteGroup {
    private static final int OPS_QUEUE_LIMIT = 200;

    private final ComplaintRepository complaints;
    private final FileComplaint fileComplaint;
    private final TrackComplaints tracker;
    private final HandleBillingWebhook billingWebhook;

    @Inject
    OpsRoutes(ComplaintRepository complaints, FileComplaint fileComplaint, TrackComplaints tracker,
            HandleBillingWebhook billingWebhook) {
        this.complaints = complaints;
        this.fileComplaint = fileComplaint;
        this.tracker = tracker;
        this.billingWebhook = billingWebhook;
    }

    @Override
    public void register(Router r) {
        r.get("/v1/ops/queue", (ctx, caller) -> {
            caller.require(Role.OPS_AGENT);
            var waiting = complaints.listByStatus(EnumSet.of(ComplaintStatus.SUBMITTED, ComplaintStatus.FAILED_FILING),
                    OPS_QUEUE_LIMIT);
            return Reply.ok(Map.of("items", waiting.stream().map(Responses.ComplaintSummary::of).toList()));
        });
        r.post("/v1/ops/complaints/{id}/filing", (ctx, caller) -> {
            caller.require(Role.OPS_AGENT);
            var b = r.body(ctx, Requests.OpsFiling.class);
            fileComplaint.recordByOps(ComplaintRoutes.complaintId(ctx), required(b.portal(), "portal"),
                    required(b.reference(), "reference"), caller.userId().toString(), caller.correlationId());
            return Reply.ok(new Responses.Status("filed"));
        });
        r.post("/v1/ops/complaints/{id}/status", (ctx, caller) -> {
            caller.require(Role.OPS_AGENT);
            var b = r.body(ctx, Requests.OpsStatus.class);
            var state = switch (required(b.state(), "state")) {
                case "assigned" -> PortalState.ASSIGNED;
                case "resolved" -> PortalState.RESOLVED;
                case "rejected" -> PortalState.REJECTED;
                default -> throw DomainException.validation(Map.of("state", List.of("assigned, resolved or rejected")));
            };
            tracker.recordByOps(ComplaintRoutes.complaintId(ctx), state, Optional.ofNullable(b.note()),
                    caller.correlationId());
            return Reply.ok(new Responses.Status(b.state()));
        });

        // Signed by the provider; authenticated by signature, not a bearer token.
        r.publicPost("/v1/billing/webhooks/razorpay", ctx -> {
            var outcome = billingWebhook.execute(new String(ctx.bodyAsBytes(), StandardCharsets.UTF_8),
                    ctx.header(Headers.RAZORPAY_SIGNATURE), ctx.attribute(Headers.CORRELATION_ID));
            return Reply.ok(new Responses.Status(outcome.name().toLowerCase(java.util.Locale.ROOT)));
        });
    }
}
