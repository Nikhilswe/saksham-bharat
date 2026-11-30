package in.sakshambharat.domain.consent;

import in.sakshambharat.domain.shared.WireEnum;

/** DPDP Act 2023 processing purposes (contracts: {@code CONSENT_PURPOSES}). */
public enum ConsentPurpose implements WireEnum {
    MEDIA_PROCESSING(true),
    LOCATION(true),
    PORTAL_SHARING(true),
    NOTIFICATIONS(false),
    MODEL_IMPROVEMENT(false);

    private final boolean required;

    ConsentPurpose(boolean required) {
        this.required = required;
    }

    public boolean required() {
        return required;
    }

    @Override
    public String wire() {
        return name().toLowerCase(java.util.Locale.ROOT);
    }
}
