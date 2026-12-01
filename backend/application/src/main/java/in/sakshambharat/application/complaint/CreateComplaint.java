package in.sakshambharat.application.complaint;

import in.sakshambharat.application.consent.Consents;
import in.sakshambharat.application.shared.Auditor;
import in.sakshambharat.application.shared.Metrics;
import in.sakshambharat.application.shared.Caller;
import in.sakshambharat.application.shared.Settings;
import in.sakshambharat.domain.complaint.Complaint;
import in.sakshambharat.domain.error.DomainException;
import in.sakshambharat.domain.error.ErrorCode;
import in.sakshambharat.domain.event.DomainEvent;
import in.sakshambharat.domain.media.MediaKind;
import in.sakshambharat.domain.media.MediaUpload;
import in.sakshambharat.domain.port.BillingRepository;
import in.sakshambharat.domain.port.ComplaintRepository;
import in.sakshambharat.domain.port.MediaRepository;
import in.sakshambharat.domain.port.Outbox;
import in.sakshambharat.domain.port.Transactions;
import in.sakshambharat.domain.shared.Ids.ComplaintId;
import in.sakshambharat.domain.shared.Ids.MediaId;
import in.sakshambharat.domain.shared.Place;
import jakarta.inject.Inject;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Supplier;

/** Creates a complaint from uploaded media and starts the drafting pipeline. */
public final class CreateComplaint {
    public record Input(List<MediaId> mediaIds, Place place, Instant capturedAt) {}

    private final ComplaintRepository complaints;
    private final MediaRepository media;
    private final BillingRepository billing;
    private final Consents consents;
    private final Outbox outbox;
    private final Transactions tx;
    private final Auditor auditor;
    private final Settings.Quotas quotas;
    private final Settings.Cities cities;
    private final Metrics metrics;
    private final Clock clock;
    private final Supplier<UUID> ids;

    @Inject
    public CreateComplaint(ComplaintRepository complaints, MediaRepository media, BillingRepository billing,
            Consents consents, Outbox outbox, Transactions tx, Auditor auditor, Settings.Quotas quotas,
            Settings.Cities cities, Metrics metrics,
            Clock clock, Supplier<UUID> ids) {
        this.complaints = complaints;
        this.media = media;
        this.billing = billing;
        this.consents = consents;
        this.outbox = outbox;
        this.tx = tx;
        this.auditor = auditor;
        this.quotas = quotas;
        this.cities = cities;
        this.metrics = metrics;
        this.clock = clock;
        this.ids = ids;
    }

    public Complaint execute(Caller caller, Input input) {
        consents.requireComplete(caller.userId());
        requireUsableMedia(caller, input.mediaIds());
        var now = clock.instant();
        var created = tx.inTransaction(() -> {
            requireQuota(caller, now);
            var year = now.atZone(ZoneOffset.UTC).getYear();
            var publicRef = "SB-%d-%05d".formatted(year, complaints.nextPublicRefNumber(year));
            var complaint = Complaint.create(new ComplaintId(ids.get()), publicRef, caller.userId(), input.mediaIds(),
                    withCity(input.place()), input.capturedAt(), now);
            complaints.insert(complaint);
            outbox.add(new DomainEvent.DraftRequested(complaint.id(), Optional.empty()));
            auditor.byCaller(caller, "complaint.created", "complaint", complaint.id(), Map.of(),
                    Map.of("publicRef", publicRef, "media", input.mediaIds().size()));
            return complaint;
        });
        metrics.count("saksham.complaint.created", "media", mediaMix(input.mediaIds()));
        return created;
    }

    /** video | voice | photos | mixed: how citizens choose to report (product metric). */
    private String mediaMix(List<MediaId> ids) {
        var kinds = ids.stream().map(id -> media.findById(id).map(MediaUpload::kind).orElse(MediaKind.IMAGE))
                .collect(java.util.stream.Collectors.toSet());
        if (kinds.size() > 1) return "mixed";
        return switch (kinds.iterator().next()) {
            case VIDEO -> "video";
            case AUDIO -> "voice";
            case IMAGE -> "photos";
        };
    }

    private void requireUsableMedia(Caller caller, List<MediaId> ids) {
        if (ids.isEmpty() || ids.size() > Complaint.MAX_MEDIA || ids.stream().distinct().count() != ids.size()) {
            throw DomainException.validation(Map.of("mediaIds", List.of("1–" + Complaint.MAX_MEDIA + " distinct items")));
        }
        var uploads = ids.stream()
                .map(id -> media.findById(id).filter(u -> u.owner().equals(caller.userId()))
                        .orElseThrow(() -> DomainException.notFound("Media " + id)))
                .toList();
        if (uploads.stream().anyMatch(u -> u.status() != MediaUpload.Status.COMPLETED)) {
            throw DomainException.conflict("All media must finish uploading first");
        }
        var images = uploads.stream().filter(u -> u.kind() == MediaKind.IMAGE).count();
        if (images > MediaKind.MAX_IMAGES_PER_REPORT) {
            throw DomainException.validation(Map.of("mediaIds",
                    List.of("At most " + MediaKind.MAX_IMAGES_PER_REPORT + " images")));
        }
    }

    private void requireQuota(Caller caller, Instant now) {
        var monthStart = in.sakshambharat.application.billing.Subscriptions.monthStart(now);
        var limit = quotas.limitFor(billing.entitlementOf(caller.userId()));
        if (complaints.countCreatedSince(caller.userId(), monthStart) >= limit) {
            metrics.count("saksham.complaint.quota_exceeded");
            throw DomainException.of(ErrorCode.QUOTA_EXCEEDED, "Monthly complaint limit reached");
        }
    }

    /** The app's city if it sent one; otherwise the configured city containing the GPS point. */
    private Place withCity(Place place) {
        if (place.city().isPresent()) return place;
        return new Place(place.point(), place.ward(), cities.locate(place.point()), place.address());
    }
}
