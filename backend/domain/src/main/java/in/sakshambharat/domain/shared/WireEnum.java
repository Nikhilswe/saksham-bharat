package in.sakshambharat.domain.shared;

import java.util.Arrays;

/**
 * An enum whose JSON/database representation is a fixed wire name shared with
 * {@code packages/contracts} (e.g. {@code water_supply}). The platform JSON module
 * serialises every {@code WireEnum} through {@link #wire()}, so no enum needs its own mapping.
 */
public interface WireEnum {
    String wire();

    static <E extends Enum<E> & WireEnum> E fromWire(Class<E> type, String wire) {
        return Arrays.stream(type.getEnumConstants())
                .filter(e -> e.wire().equals(wire))
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException(
                        "Unknown " + type.getSimpleName() + ": " + wire));
    }
}
