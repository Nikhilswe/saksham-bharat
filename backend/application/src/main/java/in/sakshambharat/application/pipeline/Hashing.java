package in.sakshambharat.application.pipeline;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.List;

/** SHA-256 of AI inputs, recorded instead of the inputs themselves (backend brief §5). */
final class Hashing {
    private Hashing() {}

    static String sha256(List<byte[]> parts) {
        try {
            var digest = MessageDigest.getInstance("SHA-256");
            parts.forEach(digest::update);
            return HexFormat.of().formatHex(digest.digest());
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is always available", e);
        }
    }

    static String sha256(String text) {
        return sha256(List.of(text.getBytes(StandardCharsets.UTF_8)));
    }
}
