package in.sakshambharat.application.auth;

import in.sakshambharat.application.shared.Auditor;
import in.sakshambharat.domain.port.AuthProvider;
import in.sakshambharat.domain.port.Transactions;
import in.sakshambharat.domain.port.UserRepository;
import in.sakshambharat.domain.shared.Ids.UserId;
import in.sakshambharat.domain.shared.LanguageCode;
import in.sakshambharat.domain.user.Role;
import in.sakshambharat.domain.user.User;
import jakarta.inject.Inject;
import java.time.Clock;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Supplier;

/** Step 2 of sign-in: check the OTP, create the account on first sign-in, return tokens. */
public final class VerifyOtp {
    public record Result(AuthProvider.Tokens tokens, User user, boolean newUser) {}

    private final AuthProvider auth;
    private final UserRepository users;
    private final Transactions tx;
    private final Auditor auditor;
    private final Clock clock;
    private final Supplier<UUID> ids;

    @Inject
    public VerifyOtp(AuthProvider auth, UserRepository users, Transactions tx, Auditor auditor, Clock clock,
            Supplier<UUID> ids) {
        this.auth = auth;
        this.users = users;
        this.tx = tx;
        this.auditor = auditor;
        this.clock = clock;
        this.ids = ids;
    }

    public Result execute(String rawPhone, String session, String code, LanguageCode language, String correlationId) {
        var phone = RequestOtp.parsePhone(rawPhone);
        var signedIn = auth.completeSignIn(phone, session, code);
        return tx.inTransaction(() -> users.findByAuthSubject(signedIn.subject())
                .map(existing -> new Result(signedIn.tokens(), existing, false))
                .orElseGet(() -> {
                    var user = new User(new UserId(ids.get()), signedIn.subject(), phone, Optional.empty(), language,
                            Optional.empty(), Optional.empty(), Set.of(Role.CITIZEN), clock.instant());
                    users.insert(user);
                    auditor.bySystem("user.signed_up", "user", user.id(), Map.of("language", language.wire()),
                            correlationId);
                    return new Result(signedIn.tokens(), user, true);
                }));
    }
}
