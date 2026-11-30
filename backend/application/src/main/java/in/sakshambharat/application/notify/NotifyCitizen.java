package in.sakshambharat.application.notify;

import in.sakshambharat.application.shared.Metrics;
import in.sakshambharat.domain.complaint.ComplaintStatus;
import in.sakshambharat.domain.consent.ConsentPurpose;
import in.sakshambharat.domain.port.ComplaintRepository;
import in.sakshambharat.domain.port.ConsentRepository;
import in.sakshambharat.domain.port.DeviceRepository;
import in.sakshambharat.domain.port.NotificationSender;
import in.sakshambharat.domain.shared.Ids.ComplaintId;
import in.sakshambharat.domain.shared.Ids.UserId;
import jakarta.inject.Inject;
import jakarta.inject.Named;
import java.util.Comparator;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Sends a status notification to every device of the complaint's owner, concurrently, and only
 * if the citizen has consented to notifications (DPDP, ADR 0022).
 */
public final class NotifyCitizen {
    private static final Logger log = LoggerFactory.getLogger(NotifyCitizen.class);

    private final ComplaintRepository complaints;
    private final DeviceRepository devices;
    private final ConsentRepository consents;
    private final NotificationSender sender;
    private final ExecutorService io;
    private final Metrics metrics;

    @Inject
    public NotifyCitizen(ComplaintRepository complaints, DeviceRepository devices, ConsentRepository consents,
            NotificationSender sender, @Named("io") ExecutorService io, Metrics metrics) {
        this.complaints = complaints;
        this.devices = devices;
        this.consents = consents;
        this.sender = sender;
        this.io = io;
        this.metrics = metrics;
    }

    /** Returns how many devices were notified. */
    public int execute(ComplaintId id, UserId owner, ComplaintStatus status) {
        if (!consentedToNotifications(owner)) return 0;
        var complaint = complaints.findById(id);
        if (complaint.isEmpty()) return 0;
        var notification = new NotificationSender.Notification("complaint.status." + status.wire(),
                complaint.get().publicRef(), status.wire());
        var sent = devices.findByUser(owner).stream()
                .map(device -> CompletableFuture.supplyAsync(() -> {
                    try {
                        sender.send(device, notification);
                        metrics.count("saksham.push", "platform", device.platform(), "outcome", "sent");
                        return 1;
                    } catch (RuntimeException e) {
                        // One dead token must not stop the others.
                        log.warn("push to {} device failed", device.platform(), e);
                        metrics.count("saksham.push", "platform", device.platform(), "outcome", "failed");
                        return 0;
                    }
                }, io))
                .toList().stream().mapToInt(CompletableFuture::join).sum();
        return sent;
    }

    private boolean consentedToNotifications(UserId owner) {
        return consents.findByUser(owner).stream()
                .filter(r -> r.purpose() == ConsentPurpose.NOTIFICATIONS)
                .max(Comparator.comparing(r -> r.at()))
                .map(r -> r.granted())
                .orElse(false);
    }
}
