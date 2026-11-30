package in.sakshambharat.application.complaint;

import in.sakshambharat.application.shared.Caller;
import in.sakshambharat.application.shared.Settings;
import in.sakshambharat.domain.complaint.Complaint;
import in.sakshambharat.domain.port.ComplaintRepository;
import in.sakshambharat.domain.port.Page;
import in.sakshambharat.domain.shared.Ids.ComplaintId;
import jakarta.inject.Inject;
import java.util.Optional;

/** Queries for the citizen's own complaints. */
public final class ReadComplaints {
    private final ComplaintStore store;
    private final ComplaintRepository complaints;
    private final Settings.Complaints settings;

    @Inject
    public ReadComplaints(ComplaintStore store, ComplaintRepository complaints, Settings.Complaints settings) {
        this.store = store;
        this.complaints = complaints;
        this.settings = settings;
    }

    public Complaint get(Caller caller, ComplaintId id) {
        return store.getOwned(caller, id);
    }

    public Page<Complaint> list(Caller caller, Optional<String> cursor, Integer limit) {
        return complaints.listByOwner(caller.userId(), cursor, settings.pageSize(limit));
    }
}
