package in.sakshambharat.application.consent;

import in.sakshambharat.application.shared.Auditor;
import in.sakshambharat.application.shared.Caller;
import in.sakshambharat.domain.consent.DataRequest;
import in.sakshambharat.domain.port.ConsentRepository;
import in.sakshambharat.domain.port.Transactions;
import jakarta.inject.Inject;
import java.time.Clock;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Supplier;

/** DPDP data-principal rights: request an export or deletion, and list requests. */
public final class DataRequests {
    private final ConsentRepository repository;
    private final Transactions tx;
    private final Auditor auditor;
    private final Clock clock;
    private final Supplier<UUID> ids;

    @Inject
    public DataRequests(ConsentRepository repository, Transactions tx, Auditor auditor, Clock clock, Supplier<UUID> ids) {
        this.repository = repository;
        this.tx = tx;
        this.auditor = auditor;
        this.clock = clock;
        this.ids = ids;
    }

    public DataRequest create(Caller caller, DataRequest.Kind kind) {
        var request = new DataRequest(ids.get(), caller.userId(), kind, DataRequest.Status.RECEIVED, clock.instant(),
                Optional.empty());
        tx.run(() -> {
            repository.insert(request);
            auditor.byCaller(caller, "data_request." + kind.wire(), "data_request", request.id(), Map.of(),
                    Map.of("kind", kind.wire()));
        });
        return request;
    }

    public List<DataRequest> list(Caller caller) {
        return repository.listByUser(caller.userId());
    }
}
