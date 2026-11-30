package in.sakshambharat.adapters.auth;

import in.sakshambharat.domain.error.DomainException;
import in.sakshambharat.domain.error.ErrorCode;
import in.sakshambharat.domain.port.AuthProvider;
import in.sakshambharat.domain.shared.PhoneNumber;
import in.sakshambharat.platform.config.AppConfig;
import java.time.Clock;
import java.util.Map;
import software.amazon.awssdk.services.cognitoidentityprovider.CognitoIdentityProviderClient;
import software.amazon.awssdk.services.cognitoidentityprovider.model.AttributeType;
import software.amazon.awssdk.services.cognitoidentityprovider.model.AuthFlowType;
import software.amazon.awssdk.services.cognitoidentityprovider.model.AuthenticationResultType;
import software.amazon.awssdk.services.cognitoidentityprovider.model.ChallengeNameType;
import software.amazon.awssdk.services.cognitoidentityprovider.model.CodeMismatchException;
import software.amazon.awssdk.services.cognitoidentityprovider.model.ExpiredCodeException;
import software.amazon.awssdk.services.cognitoidentityprovider.model.LimitExceededException;
import software.amazon.awssdk.services.cognitoidentityprovider.model.NotAuthorizedException;
import software.amazon.awssdk.services.cognitoidentityprovider.model.TooManyRequestsException;
import software.amazon.awssdk.services.cognitoidentityprovider.model.UserNotFoundException;

/**
 * Cognito passwordless sign-in with SMS OTP (choice-based {@code USER_AUTH} flow; ADR 0024).
 * Existing users get an SMS_OTP challenge; new users are signed up and confirm with the code
 * Cognito texts them, then the confirmation session signs them in. Both paths need one code.
 */
public final class CognitoAuthProvider implements AuthProvider {
    /** Marks an OTP session that belongs to a new sign-up, not a sign-in. */
    private static final String SIGN_UP = "signup:";

    private final CognitoIdentityProviderClient cognito;
    private final String clientId;
    private final AppConfig.Auth auth;
    private final Clock clock;

    public CognitoAuthProvider(CognitoIdentityProviderClient cognito, AppConfig.Auth auth, Clock clock) {
        this.cognito = cognito;
        this.clientId = auth.cognito().orElseThrow(() -> new IllegalStateException("auth.cognito not configured")).clientId();
        this.auth = auth;
        this.clock = clock;
    }

    @Override
    public Challenge startSignIn(PhoneNumber phone) {
        return translating(() -> {
            String session;
            try {
                session = cognito.initiateAuth(b -> b.clientId(clientId).authFlow(AuthFlowType.USER_AUTH)
                        .authParameters(Map.of("USERNAME", phone.e164(), "PREFERRED_CHALLENGE", "SMS_OTP"))).session();
            } catch (UserNotFoundException e) {
                cognito.signUp(b -> b.clientId(clientId).username(phone.e164())
                        .userAttributes(AttributeType.builder().name("phone_number").value(phone.e164()).build()));
                session = SIGN_UP + phone.e164();
            }
            return new Challenge(session, clock.instant().plus(auth.otpResendAfter()), auth.otpLength());
        });
    }

    @Override
    public SignedIn completeSignIn(PhoneNumber phone, String session, String code) {
        return translating(() -> {
            AuthenticationResultType result;
            if (session.startsWith(SIGN_UP)) {
                var confirmed = cognito.confirmSignUp(b -> b.clientId(clientId).username(phone.e164()).confirmationCode(code));
                result = cognito.initiateAuth(b -> b.clientId(clientId).authFlow(AuthFlowType.USER_AUTH)
                        .session(confirmed.session()).authParameters(Map.of("USERNAME", phone.e164())))
                        .authenticationResult();
            } else {
                result = cognito.respondToAuthChallenge(b -> b.clientId(clientId).session(session)
                        .challengeName(ChallengeNameType.SMS_OTP)
                        .challengeResponses(Map.of("USERNAME", phone.e164(), "SMS_OTP_CODE", code)))
                        .authenticationResult();
            }
            if (result == null) throw DomainException.unauthenticated("Sign-in needs another step");
            var subject = cognito.getUser(b -> b.accessToken(result.accessToken())).userAttributes().stream()
                    .filter(a -> a.name().equals("sub")).findFirst().orElseThrow().value();
            return new SignedIn(subject, tokens(result, null));
        });
    }

    @Override
    public Tokens refresh(String refreshToken) {
        return translating(() -> tokens(cognito.initiateAuth(b -> b.clientId(clientId)
                .authFlow(AuthFlowType.REFRESH_TOKEN_AUTH).authParameters(Map.of("REFRESH_TOKEN", refreshToken)))
                .authenticationResult(), refreshToken));
    }

    /** Cognito omits the refresh token on refresh; keep the one the client already has. */
    private Tokens tokens(AuthenticationResultType r, String existingRefresh) {
        var refresh = r.refreshToken() != null ? r.refreshToken() : existingRefresh;
        return new Tokens(r.accessToken(), refresh, clock.instant().plusSeconds(r.expiresIn()));
    }

    /** Maps Cognito errors to contract error codes, so the app shows the right message. */
    private static <T> T translating(java.util.function.Supplier<T> call) {
        try {
            return call.get();
        } catch (CodeMismatchException | ExpiredCodeException | NotAuthorizedException e) {
            throw DomainException.unauthenticated("Wrong or expired code");
        } catch (TooManyRequestsException | LimitExceededException e) {
            throw DomainException.of(ErrorCode.RATE_LIMITED, "Too many attempts; try again later");
        }
    }
}
