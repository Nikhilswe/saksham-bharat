package in.sakshambharat.domain.consent;

/** The notice version currently shown for a purpose; text lives in the app's i18n bundles. */
public record ConsentNotice(ConsentPurpose purpose, String version) {
    public ConsentNotice {
        if (version == null || !version.matches("^\\d{4}-\\d{2}-\\d{2}(\\.\\d+)?$")) {
            throw new IllegalArgumentException("Notice version must look like 2026-11-28 or 2026-11-28.1");
        }
    }

    public boolean required() {
        return purpose.required();
    }
}
