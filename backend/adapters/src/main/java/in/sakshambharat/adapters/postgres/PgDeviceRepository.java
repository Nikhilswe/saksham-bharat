package in.sakshambharat.adapters.postgres;

import com.google.inject.Inject;
import com.google.inject.Singleton;
import in.sakshambharat.domain.port.DeviceRepository;
import in.sakshambharat.domain.shared.Ids.UserId;
import java.util.List;

@Singleton
public final class PgDeviceRepository implements DeviceRepository {
    private final JdbiTransactions db;

    @Inject
    public PgDeviceRepository(JdbiTransactions db) {
        this.db = db;
    }

    /** A token belongs to one device; re-registering moves it to the latest user. */
    @Override
    public void upsert(Device d) {
        db.withHandle(h -> h.createUpdate("""
                        insert into devices (token, user_id, platform) values (:token, :user, :platform)
                        on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform,
                            updated_at = now()""")
                .bind("token", d.token()).bind("user", d.user().value()).bind("platform", d.platform()).execute());
    }

    @Override
    public List<Device> findByUser(UserId user) {
        return db.withHandle(h -> h.createQuery("select platform, token from devices where user_id = :u")
                .bind("u", user.value())
                .map((rs, ctx) -> new Device(user, rs.getString("platform"), rs.getString("token"))).list());
    }
}
