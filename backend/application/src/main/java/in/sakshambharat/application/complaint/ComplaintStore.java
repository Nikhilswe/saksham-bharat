package in.sakshambharat.application.complaint;

import in.sakshambharat.application.shared.Caller;
import in.sakshambharat.domain.complaint.Complaint;
import in.sakshambharat.domain.error.DomainException;
import in.sakshambharat.domain.event.DomainEvent;
import in.sakshambharat.domain.port.ComplaintRepository;
import in.sakshambharat.domain.shared.Ids.MediaId;
import in.sakshambharat.domain.port.MediaRepository;
import in.sakshambharat.domain.port.Outbox;
import in.sakshambharat.domain.port.Transactions;
import in.sakshambharat.domain.shared.Ids.ComplaintId;
import jakarta.inject.Inject;
import java.util.List;
import java.util.function.UnaryOperator;

/**
 * The single way complaint changes are saved: load → change → save with optimistic
 * concurrency → outbox events, all in one transaction. Keeps every use case DRY and
 * guarantees an event is published if, and only if, the change committed.
 */
public final class ComplaintStore {
    private final ComplaintRepository complaints;
    private final Outbox outbox;
    private final MediaRepository media;
    private final Transactions tx;

    @Inject
    public ComplaintStore(ComplaintRepository complaints, Outbox outbox, MediaRepository media, Transactions tx) {
        this.complaints = complaints;
        this.outbox = outbox;
        this.media = media;
        this.tx = tx;
    }

    public Complaint get(ComplaintId id) {
        return complaints.findById(id).orElseThrow(() -> DomainException.notFound("Complaint"));
    }

    public Complaint getOwned(Caller caller, ComplaintId id) {
        var complaint = get(id);
        complaint.requireOwnedBy(caller.userId());
        return complaint;
    }

    /** Applies {@code change} and saves it with {@code events}; returns the saved complaint. */
    public Complaint change(Complaint current, UnaryOperator<Complaint> change, List<DomainEvent> events) {
        return change(current, change, events, List.of());
    }

    /**
     * As {@link #change}, also linking media the citizen added to the complaint (voice details,
     * update requests, proof of fix) in the same transaction, so it is kept and deleted with it.
     */
    public Complaint change(Complaint current, UnaryOperator<Complaint> change, List<DomainEvent> events,
            List<MediaId> attachments) {
        return tx.inTransaction(() -> {
            var next = change.apply(current);
            complaints.update(next, current.updatedAt());
            attachments.forEach(m -> media.attach(m, current.id()));
            events.forEach(outbox::add);
            return next;
        });
    }
}
