package in.sakshambharat.adapters.auth;

import in.sakshambharat.domain.error.DomainException;
import in.sakshambharat.domain.port.AuthProvider;
import in.sakshambharat.domain.port.TokenVerifier;
import in.sakshambharat.domain.shared.PhoneNumber;
import in.sakshambharat.platform.config.AppConfig;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.time.Duration;
import java.util.HexFormat;
import java.util.Map;

/**
 * Sign-in without SMS (ADR 0024). The OTP is the configured code, and the OTP "session" is a
 * short-lived signed token naming the phone, so no state is stored. {@code local}: any number, test
 * only. {@code testers}: only the configured numbers, in test or beta (refused in prod).
 */
public final class LocalAuthProvider implements AuthProvider, TokenVerifier {
    private static final Duration SESSION_TTL = Duration.ofMinutes(5);
    /** In allowedPhones: every number may sign in (a beta preview for stakeholders; never prod). */
    static final String ANY_NUMBER = "*";

    private final AppConfig.Auth.Local config;
    private final Duration resendAfter;
    private final int codeLength;
    private final LocalJwt jwt;
    private final Clock clock;

    public LocalAuthProvider(AppConfig.Auth auth, Clock clock) {
        this.config = auth.local().orElseThrow(() -> new IllegalStateException("auth.local is not configured"));
        this.resendAfter = auth.otpResendAfter();
        this.codeLength = auth.otpLength();
        this.jwt = new LocalJwt(config.tokenSecret(), config.issuer(), clock);
        this.clock = clock;
    }

    @Override
    public Challenge startSignIn(PhoneNumber phone) {
        if (!config.allowedPhones().isEmpty() && !config.allowedPhones().contains(ANY_NUMBER)
                && !config.allowedPhones().contains(phone.e164())) {
            throw DomainException.of(in.sakshambharat.domain.error.ErrorCode.FORBIDDEN,
                    "This number isn't on the beta tester list yet");
        }
        var session = jwt.sign(subjectOf(phone), "otp", SESSION_TTL, Map.of());
        return new Challenge(session, clock.instant().plus(resendAfter), codeLength);
    }

    @Override
    public SignedIn completeSignIn(PhoneNumber phone, String session, String code) {
        var claims = jwt.verify(session, "otp");
        if (!claims.getSubject().equals(subjectOf(phone)) || !config.otpCode().equals(code)) {
            throw DomainException.unauthenticated("Wrong or expired code");
        }
        return new SignedIn(claims.getSubject(), issue(claims.getSubject()));
    }

    @Override
    public Tokens refresh(String refreshToken) {
        return issue(jwt.verify(refreshToken, "refresh").getSubject());
    }

    @Override
    public String verifySubject(String accessToken) {
        return jwt.verify(accessToken, "access").getSubject();
    }

    private Tokens issue(String subject) {
        var access = jwt.sign(subject, "access", config.accessTokenTtl(), Map.of());
        var refresh = jwt.sign(subject, "refresh", config.refreshTokenTtl(), Map.of());
        return new Tokens(access, refresh, clock.instant().plus(config.accessTokenTtl()));
    }

    /** Stable per phone, and not the phone itself (subjects end up in logs and tokens). */
    static String subjectOf(PhoneNumber phone) {
        try {
            var hash = MessageDigest.getInstance("SHA-256").digest(phone.e164().getBytes(StandardCharsets.UTF_8));
            return "local:" + HexFormat.of().formatHex(hash, 0, 16);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
