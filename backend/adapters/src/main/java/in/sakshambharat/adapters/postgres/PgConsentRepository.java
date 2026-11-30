package in.sakshambharat.adapters.postgres;

import static in.sakshambharat.adapters.postgres.PgComplaintRepository.instant;
import static in.sakshambharat.adapters.postgres.PgComplaintRepository.ts;

import com.google.inject.Inject;
import com.google.inject.Singleton;
import com.google.inject.name.Named;
import in.sakshambharat.domain.consent.ConsentPurpose;
import in.sakshambharat.domain.consent.ConsentRecord;
import in.sakshambharat.domain.consent.DataRequest;
import in.sakshambharat.domain.port.ConsentRepository;
import in.sakshambharat.domain.shared.Ids.UserId;
import in.sakshambharat.domain.shared.WireEnum;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Duration;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Singleton
public final class PgConsentRepository implements ConsentRepository {
    private final JdbiTransactions db;
    private final Clock clock;
    private final Duration claimLease;

    @Inject
    public PgConsentRepository(JdbiTransactions db, Clock clock, @Named("dataRequestClaimLease") Duration claimLease) {
        this.db = db;
        this.clock = clock;
        this.claimLease = claimLease;
    }

    @Override
    public void append(List<ConsentRecord> records) {
        db.withHandle(h -> {
            var batch = h.prepareBatch("""
                    insert into consent_records (id, user_id, purpose, notice_version, granted, at)
                    values (:id, :user, :purpose, :version, :granted, :at)""");
            for (var r : records) {
                batch.bind("id", r.id()).bind("user", r.user().value()).bind("purpose", r.purpose().wire())
                        .bind("version", r.noticeVersion()).bind("granted", r.granted()).bind("at", ts(r.at())).add();
            }
            return batch.execute();
        });
    }

    @Override
    public List<ConsentRecord> findByUser(UserId user) {
        return db.withHandle(h -> h.createQuery("select * from consent_records where user_id = :u order by at")
                .bind("u", user.value())
                .map((rs, ctx) -> new ConsentRecord(rs.getObject("id", UUID.class), user,
                        WireEnum.fromWire(ConsentPurpose.class, rs.getString("purpose")), rs.getString("notice_version"),
                        rs.getBoolean("granted"), instant(rs, "at")))
                .list());
    }

    @Override
    public void insert(DataRequest r) {
        db.withHandle(h -> h.createUpdate("""
                        insert into data_requests (id, user_id, kind, status, requested_at)
                        values (:id, :user, :kind, :status, :at)""")
                .bind("id", r.id()).bind("user", r.user().value()).bind("kind", r.kind().wire())
                .bind("status", r.status().wire()).bind("at", ts(r.requestedAt())).execute());
    }

    @Override
    public void update(DataRequest r) {
        db.withHandle(h -> h.createUpdate("""
                        update data_requests set status = :status, completed_at = :completed where id = :id""")
                .bind("id", r.id()).bind("status", r.status().wire())
                .bind("completed", r.completedAt().map(PgComplaintRepository::ts).orElse(null)).execute());
    }

    @Override
    public List<DataRequest> listByUser(UserId user) {
        return db.withHandle(h -> h.createQuery("select * from data_requests where user_id = :u order by requested_at desc")
                .bind("u", user.value()).map((rs, ctx) -> dataRequest(rs)).list());
    }

    /** Claims received (or abandoned) requests with a lease, skipping rows other workers hold. */
    @Override
    public List<DataRequest> claimPending(int limit) {
        var now = clock.instant();
        return db.withHandle(h -> h.createQuery("""
                        update data_requests set status = 'in_progress', claimed_until = :lease
                        where id in (
                            select id from data_requests
                            where status = 'received' or (status = 'in_progress' and claimed_until < :now)
                            order by requested_at limit :limit for update skip locked)
                        returning *""")
                .bind("now", ts(now)).bind("lease", ts(now.plus(claimLease))).bind("limit", limit)
                .map((rs, ctx) -> dataRequest(rs)).list());
    }

    private static DataRequest dataRequest(ResultSet rs) throws SQLException {
        return new DataRequest(rs.getObject("id", UUID.class), new UserId(rs.getObject("user_id", UUID.class)),
                WireEnum.fromWire(DataRequest.Kind.class, rs.getString("kind")),
                WireEnum.fromWire(DataRequest.Status.class, rs.getString("status")), instant(rs, "requested_at"),
                Optional.ofNullable(instant(rs, "completed_at")));
    }
}
