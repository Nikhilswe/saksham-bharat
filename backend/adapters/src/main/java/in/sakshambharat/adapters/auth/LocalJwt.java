package in.sakshambharat.adapters.auth;

import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.MACSigner;
import com.nimbusds.jose.crypto.MACVerifier;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import in.sakshambharat.domain.error.DomainException;
import java.nio.charset.StandardCharsets;
import java.text.ParseException;
import java.time.Clock;
import java.time.Duration;
import java.util.Date;
import java.util.Map;

/** HMAC-signed JWTs for the test environment (HS256, secret from {@code auth.local.tokenSecret}). */
final class LocalJwt {
    private final byte[] secret;
    private final String issuer;
    private final Clock clock;

    LocalJwt(String secret, String issuer, Clock clock) {
        this.secret = secret.getBytes(StandardCharsets.UTF_8);
        this.issuer = issuer;
        this.clock = clock;
    }

    String sign(String subject, String use, Duration ttl, Map<String, Object> extra) {
        var now = clock.instant();
        var claims = new JWTClaimsSet.Builder().issuer(issuer).subject(subject).claim("token_use", use)
                .issueTime(Date.from(now)).expirationTime(Date.from(now.plus(ttl)));
        extra.forEach(claims::claim);
        var jwt = new SignedJWT(new JWSHeader(JWSAlgorithm.HS256), claims.build());
        try {
            jwt.sign(new MACSigner(secret));
        } catch (JOSEException e) {
            throw new IllegalStateException("Cannot sign token", e);
        }
        return jwt.serialize();
    }

    /** Verifies signature, issuer, expiry and intended use; returns the claims. */
    JWTClaimsSet verify(String token, String use) {
        try {
            var jwt = SignedJWT.parse(token);
            if (!jwt.verify(new MACVerifier(secret))) throw invalid();
            var claims = jwt.getJWTClaimsSet();
            var expired = claims.getExpirationTime() == null || claims.getExpirationTime().toInstant().isBefore(clock.instant());
            if (expired || !issuer.equals(claims.getIssuer()) || !use.equals(claims.getStringClaim("token_use"))) {
                throw invalid();
            }
            return claims;
        } catch (ParseException | JOSEException e) {
            throw invalid();
        }
    }

    private static DomainException invalid() {
        return DomainException.unauthenticated("Invalid or expired token");
    }
}
