package in.sakshambharat.api.routes;

import static in.sakshambharat.api.dto.Requests.required;

import com.google.inject.Inject;
import in.sakshambharat.api.dto.Requests;
import in.sakshambharat.api.dto.Responses;
import in.sakshambharat.api.http.Reply;
import in.sakshambharat.api.http.RouteGroup;
import in.sakshambharat.api.http.Router;
import in.sakshambharat.application.complaint.CitizenActions;
import in.sakshambharat.application.complaint.CreateComplaint;
import in.sakshambharat.application.complaint.Departments;
import in.sakshambharat.application.complaint.ReadComplaints;
import in.sakshambharat.application.media.Uploads;
import in.sakshambharat.application.shared.RecordClientEvents;
import in.sakshambharat.domain.complaint.Complaint;
import in.sakshambharat.domain.complaint.DraftFields;
import in.sakshambharat.domain.error.DomainException;
import in.sakshambharat.domain.port.MediaStorage;
import in.sakshambharat.domain.shared.Ids.ComplaintId;
import in.sakshambharat.domain.shared.Ids.MediaId;
import io.javalin.http.Context;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/** Media uploads, complaints and every citizen action on them, departments and app audit events. */
public final class ComplaintRoutes implements RouteGroup {
    private final Uploads uploads;
    private final CreateComplaint createComplaint;
    private final ReadComplaints read;
    private final CitizenActions actions;
    private final Departments departments;
    private final RecordClientEvents clientEvents;

    @Inject
    ComplaintRoutes(Uploads uploads, CreateComplaint createComplaint, ReadComplaints read, CitizenActions actions,
            Departments departments, RecordClientEvents clientEvents) {
        this.uploads = uploads;
        this.createComplaint = createComplaint;
        this.read = read;
        this.actions = actions;
        this.departments = departments;
        this.clientEvents = clientEvents;
    }

    @Override
    public void register(Router r) {
        // ---- media ----
        r.post("/v1/media/uploads", (ctx, caller) -> {
            var b = r.body(ctx, Requests.CreateUpload.class);
            var plan = uploads.create(caller, new Uploads.Declared(new MediaId(required(b.mediaId(), "mediaId")),
                    required(b.kind(), "kind"), required(b.mimeType(), "mimeType"), required(b.sizeBytes(), "sizeBytes"),
                    Optional.ofNullable(b.durationMs()), required(b.sha256(), "sha256")));
            return Reply.created(new Responses.UploadPlan(plan.mediaId().value(), plan.uploadId(), plan.partSizeBytes(),
                    plan.parts().stream().map(p -> new Responses.UploadPart(p.partNumber(), p.url().toString())).toList(),
                    plan.expiresAt()));
        });
        r.post("/v1/media/uploads/{mediaId}/complete", (ctx, caller) -> {
            var b = r.body(ctx, Requests.CompleteUpload.class);
            var parts = required(b.parts(), "parts").stream()
                    .map(p -> new MediaStorage.CompletedPart(required(p.partNumber(), "partNumber"), required(p.etag(), "etag")))
                    .toList();
            uploads.complete(caller, mediaId(ctx, "mediaId"), required(b.uploadId(), "uploadId"), parts);
            return Reply.noContent();
        });

        // ---- complaints ----
        r.post("/v1/complaints", (ctx, caller) -> {
            var b = r.body(ctx, Requests.CreateComplaint.class);
            var media = required(b.mediaIds(), "mediaIds").stream().map(MediaId::new).toList();
            return Reply.created(dto(createComplaint.execute(caller, new CreateComplaint.Input(media,
                    required(b.place(), "place"), required(b.capturedAt(), "capturedAt")))));
        });
        r.get("/v1/complaints", (ctx, caller) -> {
            var limit = Optional.ofNullable(ctx.queryParam("limit")).map(ComplaintRoutes::parseLimit).orElse(null);
            var page = read.list(caller, Optional.ofNullable(ctx.queryParam("cursor")), limit);
            return Reply.ok(Responses.PageDto.of(page, Responses.ComplaintSummary::of));
        });
        r.get("/v1/complaints/{id}", (ctx, caller) -> Reply.ok(dto(read.get(caller, complaintId(ctx)))));
        r.patch("/v1/complaints/{id}/draft", (ctx, caller) -> {
            var b = r.body(ctx, Requests.UpdateDraft.class);
            var c = required(b.changes(), "changes");
            var changes = new DraftFields.Changes(Optional.ofNullable(c.title()), Optional.ofNullable(c.description()),
                    Optional.ofNullable(c.category()), Optional.ofNullable(c.departmentId()), Optional.ofNullable(c.place()),
                    Optional.ofNullable(c.priority()));
            return Reply.ok(dto(actions.editDraft(caller, complaintId(ctx), required(b.expectedVersion(), "expectedVersion"),
                    changes)));
        });
        r.post("/v1/complaints/{id}/details", (ctx, caller) -> {
            var b = r.body(ctx, Requests.AddDetails.class);
            return Reply.accepted(dto(actions.addDetailsByVoice(caller, complaintId(ctx),
                    required(b.expectedVersion(), "expectedVersion"), new MediaId(required(b.audioMediaId(), "audioMediaId")))));
        });
        r.post("/v1/complaints/{id}/submit", (ctx, caller) -> {
            var b = r.body(ctx, Requests.Submit.class);
            return Reply.ok(dto(actions.submit(caller, complaintId(ctx), required(b.draftVersion(), "draftVersion"))));
        });
        r.post("/v1/complaints/{id}/escalate", (ctx, caller) -> {
            var b = r.body(ctx, Requests.Escalate.class);
            return Reply.ok(dto(actions.escalate(caller, complaintId(ctx), Optional.ofNullable(b.reason()))));
        });
        r.post("/v1/complaints/{id}/ask-update", (ctx, caller) -> {
            var b = r.body(ctx, Requests.AskUpdate.class);
            return Reply.ok(dto(actions.askUpdate(caller, complaintId(ctx), Optional.ofNullable(b.text()),
                    Optional.ofNullable(b.audioMediaId()).map(MediaId::new))));
        });
        r.post("/v1/complaints/{id}/confirm-resolution", (ctx, caller) -> {
            var b = r.body(ctx, Requests.ConfirmResolution.class);
            return Reply.ok(dto(actions.confirmResolution(caller, complaintId(ctx), required(b.resolved(), "resolved"),
                    Optional.ofNullable(b.videoMediaId()).map(MediaId::new), Optional.ofNullable(b.reason()))));
        });

        // ---- reference data and app audit ----
        r.get("/v1/departments", (ctx, caller) -> Reply.ok(Map.of("items",
                departments.list().stream().map(Responses.Department::of).toList())));
        r.post("/v1/audit-events", (ctx, caller) -> {
            var b = r.body(ctx, Requests.ClientEvents.class);
            var events = required(b.events(), "events").stream()
                    .map(e -> new RecordClientEvents.ClientEvent(required(e.at(), "at"), required(e.action(), "action"),
                            required(e.entityType(), "entityType"), required(e.entityId(), "entityId"),
                            e.before() == null ? Map.of() : e.before(), e.after() == null ? Map.of() : e.after(),
                            required(e.correlationId(), "correlationId"), required(e.context(), "context").asMap()))
                    .toList();
            return Reply.accepted(new Responses.Count(clientEvents.execute(caller, events)));
        });
    }

    private Responses.ComplaintDto dto(Complaint c) {
        var all = departments.list();
        return Responses.ComplaintDto.of(c, id -> all.stream().filter(d -> d.id().equals(id)).findFirst()
                .map(Responses.Department::of)
                .orElse(new Responses.Department(id, id, Optional.empty())));
    }

    static ComplaintId complaintId(Context ctx) {
        try {
            return ComplaintId.of(ctx.pathParam("id"));
        } catch (IllegalArgumentException e) {
            throw DomainException.notFound("Complaint");
        }
    }

    private static MediaId mediaId(Context ctx, String param) {
        try {
            return MediaId.of(ctx.pathParam(param));
        } catch (IllegalArgumentException e) {
            throw DomainException.notFound("Media");
        }
    }

    private static int parseLimit(String raw) {
        try {
            return Integer.parseInt(raw);
        } catch (NumberFormatException e) {
            throw DomainException.validation(Map.of("limit", List.of("Must be a number")));
        }
    }
}
