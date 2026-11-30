package in.sakshambharat.api.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonInclude.Include;
import in.sakshambharat.application.billing.BuyPlan;
import in.sakshambharat.application.billing.Subscriptions;
import in.sakshambharat.domain.billing.Entitlement;
import in.sakshambharat.domain.complaint.Actor;
import in.sakshambharat.domain.complaint.Category;
import in.sakshambharat.domain.complaint.Complaint;
import in.sakshambharat.domain.complaint.ComplaintStatus;
import in.sakshambharat.domain.complaint.Draft;
import in.sakshambharat.domain.complaint.DraftFields;
import in.sakshambharat.domain.complaint.Priority;
import in.sakshambharat.domain.consent.ConsentNotice;
import in.sakshambharat.domain.consent.ConsentPurpose;
import in.sakshambharat.domain.consent.ConsentRecord;
import in.sakshambharat.domain.consent.DataRequest;
import in.sakshambharat.domain.port.AuthProvider;
import in.sakshambharat.domain.port.DepartmentRepository;
import in.sakshambharat.domain.port.Page;
import in.sakshambharat.domain.shared.LanguageCode;
import in.sakshambharat.domain.shared.Place;
import in.sakshambharat.domain.user.Role;
import in.sakshambharat.domain.user.User;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;

/**
 * Response bodies, field for field as in packages/contracts. Fields the contract marks
 * {@code nullable} are {@code @JsonInclude(ALWAYS)}; {@code optional} fields are Optionals and
 * are omitted when empty. The contract test (api tests) checks every response against the OpenAPI.
 */
public final class Responses {
    private Responses() {}

    public record AuthTokens(String accessToken, String refreshToken, Instant expiresAt) {
        public static AuthTokens of(AuthProvider.Tokens t) {
            return new AuthTokens(t.accessToken(), t.refreshToken(), t.expiresAt());
        }
    }

    public record OtpChallenge(String session, Instant resendAfter, int codeLength) {
        public static OtpChallenge of(AuthProvider.Challenge c) {
            return new OtpChallenge(c.session(), c.resendAfter(), c.codeLength());
        }
    }

    public record Profile(UUID userId, String phoneMasked, @JsonInclude(Include.ALWAYS) String name, LanguageCode language,
            @JsonInclude(Include.ALWAYS) String city, @JsonInclude(Include.ALWAYS) String ward, List<Role> roles) {
        public static Profile of(User u) {
            return new Profile(u.id().value(), u.phone().masked(), u.name().orElse(null), u.language(),
                    u.city().orElse(null), u.ward().orElse(null), u.roles().stream().sorted().toList());
        }
    }

    public record Notice(ConsentPurpose purpose, String version, boolean required) {
        public static Notice of(ConsentNotice n) {
            return new Notice(n.purpose(), n.version(), n.required());
        }
    }

    public record Consent(UUID id, ConsentPurpose purpose, String noticeVersion, boolean granted, Instant at) {
        public static Consent of(ConsentRecord r) {
            return new Consent(r.id(), r.purpose(), r.noticeVersion(), r.granted(), r.at());
        }
    }

    public record ConsentState(List<Notice> notices, List<Consent> records, boolean complete) {}

    public record DataRequestDto(UUID id, DataRequest.Kind kind, DataRequest.Status status, Instant requestedAt,
            @JsonInclude(Include.ALWAYS) Instant completedAt) {
        public static DataRequestDto of(DataRequest r) {
            return new DataRequestDto(r.id(), r.kind(), r.status(), r.requestedAt(), r.completedAt().orElse(null));
        }
    }

    public record Subscription(Entitlement plan, @JsonInclude(Include.ALWAYS) Instant validUntil,
            int monthlyComplaints, int usedThisMonth) {
        public static Subscription of(Subscriptions.Subscription s) {
            return new Subscription(s.plan(), s.validUntil().orElse(null), s.monthlyComplaints(), s.usedThisMonth());
        }
    }

    public record PlanOffer(Entitlement plan, int monthlyComplaints, long priceInr, int periodDays) {
        static PlanOffer of(Subscriptions.Offer o) {
            return new PlanOffer(o.plan(), o.monthlyComplaints(), o.priceInr(), o.periodDays());
        }
    }

    public record PlansView(Subscription current, List<PlanOffer> offers) {
        public static PlansView of(Subscriptions.View v) {
            return new PlansView(Subscription.of(v.current()), v.offers().stream().map(PlanOffer::of).toList());
        }
    }

    /** {@code status}: approved (with the new subscription) | pending (with a payment link). */
    public record CheckoutResult(String status, Optional<Subscription> subscription, Optional<String> paymentUrl) {
        public static CheckoutResult of(BuyPlan.Result result) {
            return switch (result) {
                case BuyPlan.Result.Approved a ->
                        new CheckoutResult("approved", Optional.of(Subscription.of(a.subscription())), Optional.empty());
                case BuyPlan.Result.Pending p ->
                        new CheckoutResult("pending", Optional.empty(), Optional.of(p.paymentUrl().toString()));
            };
        }
    }

    public record Department(String id, String name, Optional<String> portal) {
        public static Department of(DepartmentRepository.Department d) {
            return new Department(d.id(), d.name(), d.portal());
        }
    }

    public record UploadPart(int partNumber, String url) {}

    public record UploadPlan(UUID mediaId, String uploadId, long partSizeBytes, List<UploadPart> parts, Instant expiresAt) {}

    public record DraftDto(String title, String description, Category category, String departmentId, Place place,
            Priority priority, int version, Department department, Optional<Draft.Transcript> transcript,
            Optional<Draft.Provenance> generatedBy, List<String> editedFields, Instant updatedAt) {}

    public record FilingDto(String portal, String reference, Instant filedAt) {}

    public record TimelineEventDto(UUID id, ComplaintStatus status, Instant at, Optional<String> note, Actor actor) {}

    public record ComplaintDto(UUID id, String publicRef, ComplaintStatus status,
            @JsonInclude(Include.ALWAYS) DraftDto draft, List<UUID> mediaIds,
            @JsonInclude(Include.ALWAYS) FilingDto filing, @JsonInclude(Include.ALWAYS) Instant slaDueAt,
            @JsonInclude(Include.ALWAYS) Instant nextFollowUpAt, List<TimelineEventDto> timeline, Instant createdAt,
            Instant updatedAt) {

        /** {@code departments} resolves the draft's department ID to its name for display. */
        public static ComplaintDto of(Complaint c, Function<String, Department> departments) {
            return new ComplaintDto(c.id().value(), c.publicRef(), c.status(),
                    c.draft().map(d -> draft(d, departments)).orElse(null),
                    c.mediaIds().stream().map(m -> m.value()).toList(),
                    c.filing().map(f -> new FilingDto(f.portal(), f.reference(), f.filedAt())).orElse(null),
                    c.slaDueAt().orElse(null), c.nextFollowUpAt().orElse(null),
                    c.timeline().stream().map(e -> new TimelineEventDto(e.id(), e.status(), e.at(), e.note(), e.actor()))
                            .toList(),
                    c.createdAt(), c.updatedAt());
        }

        private static DraftDto draft(Draft d, Function<String, Department> departments) {
            var f = d.fields();
            return new DraftDto(f.title(), f.description(), f.category(), f.departmentId(), f.place(), f.priority(),
                    d.version(), departments.apply(f.departmentId()), d.transcript(), d.generatedBy(),
                    d.editedFields().stream().map(Responses::fieldName).toList(), d.updatedAt());
        }
    }

    public record ComplaintSummary(UUID id, String publicRef, ComplaintStatus status,
            @JsonInclude(Include.ALWAYS) Instant slaDueAt, Instant updatedAt, @JsonInclude(Include.ALWAYS) String title,
            @JsonInclude(Include.ALWAYS) Category category, @JsonInclude(Include.ALWAYS) String ward, double progress) {
        public static ComplaintSummary of(Complaint c) {
            return new ComplaintSummary(c.id().value(), c.publicRef(), c.status(), c.slaDueAt().orElse(null),
                    c.updatedAt(), c.draft().map(d -> d.fields().title()).orElse(null),
                    c.draft().map(d -> d.fields().category()).orElse(null), c.capturedAt().ward().orElse(null),
                    c.status().progress());
        }
    }

    public record PageDto<T>(List<T> items, @JsonInclude(Include.ALWAYS) String nextCursor) {
        public static <A, T> PageDto<T> of(Page<A> page, Function<A, T> map) {
            return new PageDto<>(page.items().stream().map(map).toList(), page.nextCursor().orElse(null));
        }
    }

    public record Count(int count) {}

    public record Status(String status) {}

    /** {@code EditableDraftFields} keys in packages/contracts use camelCase. */
    public static String fieldName(DraftFields.Field field) {
        return switch (field) {
            case DEPARTMENT_ID -> "departmentId";
            default -> field.name().toLowerCase(Locale.ROOT);
        };
    }
}
