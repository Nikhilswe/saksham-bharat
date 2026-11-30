package in.sakshambharat.domain.port;

import in.sakshambharat.domain.consent.ConsentRecord;
import in.sakshambharat.domain.consent.DataRequest;
import in.sakshambharat.domain.shared.Ids.UserId;
import java.util.List;

/** Consent records are append-only; data requests track DPDP rights. */
public interface ConsentRepository {
    void append(List<ConsentRecord> records);

    List<ConsentRecord> findByUser(UserId user);

    void insert(DataRequest request);

    void update(DataRequest request);

    List<DataRequest> listByUser(UserId user);

    List<DataRequest> claimPending(int limit);
}
