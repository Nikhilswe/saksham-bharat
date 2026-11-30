package in.sakshambharat.adapters.auth;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.jwk.source.JWKSourceBuilder;
import com.nimbusds.jose.proc.JWSVerificationKeySelector;
import com.nimbusds.jose.proc.SecurityContext;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.proc.DefaultJWTClaimsVerifier;
import com.nimbusds.jwt.proc.DefaultJWTProcessor;
import in.sakshambharat.domain.error.DomainException;
import in.sakshambharat.domain.port.TokenVerifier;
import java.net.MalformedURLException;
import java.net.URI;
import java.util.Set;

/**
 * Verifies Cognito access tokens against the user pool's published keys (JWKS, cached and
 * refreshed by Nimbus): RS256 signature, issuer, expiry, {@code token_use = access} and our client ID.
 */
public final class CognitoTokenVerifier implements TokenVerifier {
    private final DefaultJWTProcessor<SecurityContext> processor = new DefaultJWTProcessor<>();
    private final String clientId;

    public CognitoTokenVerifier(String region, String userPoolId, String clientId) {
        this.clientId = clientId;
        var issuer = "https://cognito-idp." + region + ".amazonaws.com/" + userPoolId;
        try {
            var keys = JWKSourceBuilder.<SecurityContext>create(URI.create(issuer + "/.well-known/jwks.json").toURL())
                    .retrying(true).build();
            processor.setJWSKeySelector(new JWSVerificationKeySelector<>(JWSAlgorithm.RS256, keys));
        } catch (MalformedURLException e) {
            throw new IllegalStateException("Bad Cognito issuer URL", e);
        }
        processor.setJWTClaimsSetVerifier(new DefaultJWTClaimsVerifier<>(
                new JWTClaimsSet.Builder().issuer(issuer).claim("token_use", "access").build(),
                Set.of("sub", "exp", "client_id")));
    }

    @Override
    public String verifySubject(String accessToken) {
        try {
            var claims = processor.process(accessToken, null);
            if (!clientId.equals(claims.getStringClaim("client_id"))) throw new IllegalArgumentException("wrong client");
            return claims.getSubject();
        } catch (Exception e) {
            throw DomainException.unauthenticated("Invalid or expired token");
        }
    }
}
