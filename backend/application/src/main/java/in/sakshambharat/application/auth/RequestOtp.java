package in.sakshambharat.application.auth;

import in.sakshambharat.domain.error.DomainException;
import in.sakshambharat.domain.port.AuthProvider;
import in.sakshambharat.domain.shared.PhoneNumber;
import jakarta.inject.Inject;
import java.util.List;
import java.util.Map;

/** Step 1 of sign-in: send an OTP to the phone. */
public final class RequestOtp {
    private final AuthProvider auth;

    @Inject
    public RequestOtp(AuthProvider auth) {
        this.auth = auth;
    }

    public AuthProvider.Challenge execute(String rawPhone) {
        return auth.startSignIn(parsePhone(rawPhone));
    }

    static PhoneNumber parsePhone(String raw) {
        try {
            return PhoneNumber.parse(raw);
        } catch (IllegalArgumentException e) {
            throw DomainException.validation(Map.of("phone", List.of(e.getMessage())));
        }
    }
}
