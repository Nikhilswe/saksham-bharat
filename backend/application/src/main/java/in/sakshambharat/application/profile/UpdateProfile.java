package in.sakshambharat.application.profile;

import in.sakshambharat.application.shared.Auditor;
import in.sakshambharat.application.shared.Caller;
import in.sakshambharat.domain.port.Transactions;
import in.sakshambharat.domain.port.UserRepository;
import in.sakshambharat.domain.shared.LanguageCode;
import in.sakshambharat.domain.user.User;
import jakarta.inject.Inject;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;

/** Partial profile update; only present fields change, and the diff is audited. */
public final class UpdateProfile {
    public record Changes(Optional<Optional<String>> name, Optional<LanguageCode> language,
            Optional<Optional<String>> city, Optional<Optional<String>> ward) {}

    private final UserRepository users;
    private final GetProfile getProfile;
    private final Transactions tx;
    private final Auditor auditor;

    @Inject
    public UpdateProfile(UserRepository users, GetProfile getProfile, Transactions tx, Auditor auditor) {
        this.users = users;
        this.getProfile = getProfile;
        this.tx = tx;
        this.auditor = auditor;
    }

    public User execute(Caller caller, Changes changes) {
        return tx.inTransaction(() -> {
            var before = getProfile.execute(caller);
            var after = before.withProfile(changes.name().orElse(before.name()),
                    changes.language().orElse(before.language()), changes.city().orElse(before.city()),
                    changes.ward().orElse(before.ward()));
            users.update(after);
            Map<String, Object> was = new HashMap<>();
            Map<String, Object> now = new HashMap<>();
            diff("name", before.name(), after.name(), was, now);
            diff("language", before.language().wire(), after.language().wire(), was, now);
            diff("city", before.city(), after.city(), was, now);
            diff("ward", before.ward(), after.ward(), was, now);
            if (!now.isEmpty()) auditor.byCaller(caller, "profile.updated", "user", caller.userId(), was, now);
            return after;
        });
    }

    private static void diff(String field, Object before, Object after, Map<String, Object> was, Map<String, Object> now) {
        if (!before.equals(after)) {
            was.put(field, String.valueOf(before));
            now.put(field, String.valueOf(after));
        }
    }
}
