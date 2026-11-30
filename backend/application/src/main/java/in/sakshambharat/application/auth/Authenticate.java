package in.sakshambharat.application.auth;

import in.sakshambharat.application.shared.Caller;
import in.sakshambharat.domain.error.DomainException;
import in.sakshambharat.domain.port.TokenVerifier;
import in.sakshambharat.domain.port.UserRepository;
import jakarta.inject.Inject;

/** Resolves a bearer token to a {@link Caller}; roles come from our database, not the token. */
public final class Authenticate {
    private final TokenVerifier tokens;
    private final UserRepository users;

    @Inject
    public Authenticate(TokenVerifier tokens, UserRepository users) {
        this.tokens = tokens;
        this.users = users;
    }

    public Caller execute(String accessToken, String correlationId) {
        var subject = tokens.verifySubject(accessToken);
        var user = users.findByAuthSubject(subject)
                .orElseThrow(() -> DomainException.unauthenticated("Unknown account"));
        return new Caller(user.id(), user.roles(), correlationId);
    }
}
