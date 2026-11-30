package in.sakshambharat.domain.port;

/** Verifies an access token and returns its subject; throws UNAUTHENTICATED otherwise. */
public interface TokenVerifier {
    String verifySubject(String accessToken);
}
