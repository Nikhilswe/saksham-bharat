package in.sakshambharat.application.auth;

import in.sakshambharat.domain.port.AuthProvider;
import jakarta.inject.Inject;

/** Exchanges a refresh token for new tokens. */
public final class RefreshSession {
    private final AuthProvider auth;

    @Inject
    public RefreshSession(AuthProvider auth) {
        this.auth = auth;
    }

    public AuthProvider.Tokens execute(String refreshToken) {
        return auth.refresh(refreshToken);
    }
}
