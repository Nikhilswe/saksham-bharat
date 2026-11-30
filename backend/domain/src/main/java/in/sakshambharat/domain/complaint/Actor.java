package in.sakshambharat.domain.complaint;

import in.sakshambharat.domain.shared.WireEnum;

/** Who caused a timeline event. */
public enum Actor implements WireEnum {
    CITIZEN, SAKSHAM, PORTAL, OPS;

    @Override
    public String wire() {
        return name().toLowerCase(java.util.Locale.ROOT);
    }
}
