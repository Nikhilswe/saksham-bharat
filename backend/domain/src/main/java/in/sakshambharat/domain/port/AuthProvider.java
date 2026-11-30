package in.sakshambharat.domain.port;

import in.sakshambharat.domain.shared.PhoneNumber;
import java.time.Instant;

/**
 * Passwordless phone-OTP sign-in. Cognito SMS OTP in beta/prod; a local provider in test (ADR 0024).
 */
public interface AuthProvider {
    record Challenge(String session, Instant resendAfter, int codeLength) {}

    record Tokens(String accessToken, String refreshToken, Instant expiresAt) {}

    /** {@code subject} is the identity provider's stable user ID. */
    record SignedIn(String subject, Tokens tokens) {}

    Challenge startSignIn(PhoneNumber phone);

    SignedIn completeSignIn(PhoneNumber phone, String session, String code);

    Tokens refresh(String refreshToken);
}
