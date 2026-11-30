package in.sakshambharat.api.dto;

import in.sakshambharat.domain.complaint.Category;
import in.sakshambharat.domain.complaint.Priority;
import in.sakshambharat.domain.consent.ConsentPurpose;
import in.sakshambharat.domain.consent.DataRequest;
import in.sakshambharat.domain.error.DomainException;
import in.sakshambharat.domain.media.MediaKind;
import in.sakshambharat.domain.shared.LanguageCode;
import in.sakshambharat.domain.shared.Place;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Request bodies, field for field as in packages/contracts. Jackson rejects unknown fields;
 * {@link #required} turns a missing required field into VALIDATION_FAILED naming that field.
 */
public final class Requests {
    private Requests() {}

    public static <T> T required(T value, String field) {
        if (value == null) throw DomainException.validation(Map.of(field, List.of("Required")));
        return value;
    }

    public record RequestOtp(String phone) {}

    public record VerifyOtp(String phone, String session, String code) {}

    public record Refresh(String refreshToken) {}

    public record ConsentDecision(ConsentPurpose purpose, String noticeVersion, Boolean granted) {}

    public record RecordConsent(List<ConsentDecision> decisions) {}

    public record CreateDataRequest(DataRequest.Kind kind) {}

    public record Checkout(in.sakshambharat.domain.billing.Entitlement plan) {}

    public record RegisterDevice(String platform, String token) {}

    public record CreateUpload(UUID mediaId, MediaKind kind, String mimeType, Long sizeBytes, Long durationMs, String sha256) {}

    public record CompletedPart(Integer partNumber, String etag) {}

    public record CompleteUpload(String uploadId, List<CompletedPart> parts) {}

    public record CreateComplaint(List<UUID> mediaIds, Place place, Instant capturedAt, LanguageCode spokenLanguageHint) {}

    /** A partial edit; absent fields are unchanged. */
    public record DraftChanges(String title, String description, Category category, String departmentId, Place place,
            Priority priority) {}

    public record UpdateDraft(Integer expectedVersion, DraftChanges changes) {}

    public record AddDetails(Integer expectedVersion, UUID audioMediaId) {}

    public record Submit(Integer draftVersion) {}

    public record Escalate(String reason) {}

    public record AskUpdate(String text, UUID audioMediaId) {}

    public record ConfirmResolution(Boolean resolved, UUID videoMediaId, String reason) {}

    public record ClientEvent(Instant at, String action, String entityType, String entityId, Map<String, Object> before,
            Map<String, Object> after, String correlationId, ClientContext context) {}

    /** {@code platform}: ios | android. */
    public record ClientContext(String platform, String appVersion, String screen) {
        /** As stored with the audit entry; an absent screen is left out. */
        public Map<String, Object> asMap() {
            var map = new java.util.LinkedHashMap<String, Object>();
            map.put("platform", platform);
            map.put("appVersion", appVersion);
            if (screen != null) map.put("screen", screen);
            return map;
        }
    }

    public record ClientEvents(List<ClientEvent> events) {}

    public record OpsFiling(String portal, String reference) {}

    /** {@code state}: assigned | resolved | rejected. */
    public record OpsStatus(String state, String note) {}
}
