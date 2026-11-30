package in.sakshambharat.domain.user;

import in.sakshambharat.domain.shared.WireEnum;

/** Roles from the backend brief §2. */
public enum Role implements WireEnum {
    CITIZEN, SOCIETY_ADMIN, OPS_AGENT, ADMIN;

    @Override
    public String wire() {
        return name().toLowerCase(java.util.Locale.ROOT);
    }
}
