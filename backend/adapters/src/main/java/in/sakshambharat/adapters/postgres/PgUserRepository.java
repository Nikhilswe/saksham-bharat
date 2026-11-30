package in.sakshambharat.adapters.postgres;

import static in.sakshambharat.adapters.postgres.PgComplaintRepository.instant;
import static in.sakshambharat.adapters.postgres.PgComplaintRepository.ts;

import com.google.inject.Inject;
import com.google.inject.Singleton;
import in.sakshambharat.domain.port.UserRepository;
import in.sakshambharat.domain.shared.Ids.UserId;
import in.sakshambharat.domain.shared.LanguageCode;
import in.sakshambharat.domain.shared.PhoneNumber;
import in.sakshambharat.domain.shared.WireEnum;
import in.sakshambharat.domain.user.Role;
import in.sakshambharat.domain.user.User;
import java.util.Arrays;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;

@Singleton
public final class PgUserRepository implements UserRepository {
    /** Phone kept for an anonymised account: a valid-format placeholder that maps to no one. */
    private static final String ANONYMISED_PHONE = "+910000000000";

    private final JdbiTransactions db;

    @Inject
    public PgUserRepository(JdbiTransactions db) {
        this.db = db;
    }

    @Override
    public Optional<User> findById(UserId id) {
        return find("id = :v", id.value());
    }

    @Override
    public Optional<User> findByAuthSubject(String subject) {
        return find("auth_subject = :v", subject);
    }

    private Optional<User> find(String where, Object value) {
        return db.withHandle(h -> h.createQuery("select * from users where anonymised_at is null and " + where)
                .bind("v", value)
                .map((rs, ctx) -> new User(new UserId(rs.getObject("id", UUID.class)), rs.getString("auth_subject"),
                        new PhoneNumber(rs.getString("phone_e164")), Optional.ofNullable(rs.getString("name")),
                        WireEnum.fromWire(LanguageCode.class, rs.getString("language")),
                        Optional.ofNullable(rs.getString("city")), Optional.ofNullable(rs.getString("ward")),
                        Arrays.stream((String[]) rs.getArray("roles").getArray())
                                .map(r -> WireEnum.fromWire(Role.class, r)).collect(Collectors.toSet()),
                        instant(rs, "created_at")))
                .findOne());
    }

    @Override
    public void insert(User u) {
        db.withHandle(h -> h.createUpdate("""
                        insert into users (id, auth_subject, phone_e164, name, language, city, ward, roles, created_at)
                        values (:id, :sub, :phone, :name, :lang, :city, :ward, :roles, :created)""")
                .bind("id", u.id().value()).bind("sub", u.authSubject()).bind("phone", u.phone().e164())
                .bind("name", u.name().orElse(null)).bind("lang", u.language().wire())
                .bind("city", u.city().orElse(null)).bind("ward", u.ward().orElse(null))
                .bind("roles", u.roles().stream().map(Role::wire).toArray(String[]::new))
                .bind("created", ts(u.createdAt())).execute());
    }

    @Override
    public void update(User u) {
        db.withHandle(h -> h.createUpdate("""
                        update users set name = :name, language = :lang, city = :city, ward = :ward, roles = :roles
                        where id = :id""")
                .bind("id", u.id().value()).bind("name", u.name().orElse(null)).bind("lang", u.language().wire())
                .bind("city", u.city().orElse(null)).bind("ward", u.ward().orElse(null))
                .bind("roles", u.roles().stream().map(Role::wire).toArray(String[]::new)).execute());
    }

    /**
     * DPDP deletion (ADR 0022): erases personal fields and detaches the sign-in identity. Complaints
     * stay (some are on government portals) but no longer link to a person.
     */
    @Override
    public void anonymise(UserId id) {
        db.withHandle(h -> {
            h.createUpdate("""
                            update users set phone_e164 = :phone, name = null, city = null, ward = null,
                                auth_subject = 'anonymised:' || id, anonymised_at = now()
                            where id = :id""")
                    .bind("id", id.value()).bind("phone", ANONYMISED_PHONE).execute();
            h.createUpdate("delete from devices where user_id = :id").bind("id", id.value()).execute();
            return null;
        });
    }
}
