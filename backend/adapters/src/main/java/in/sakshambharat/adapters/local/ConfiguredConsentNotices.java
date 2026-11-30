package in.sakshambharat.adapters.local;

import in.sakshambharat.domain.consent.ConsentNotice;
import in.sakshambharat.domain.consent.ConsentPurpose;
import in.sakshambharat.domain.port.ConsentNotices;
import java.util.List;
import java.util.Map;

/** Notice versions from {@code consent.notices}; a legal text change is a config change. */
public final class ConfiguredConsentNotices implements ConsentNotices {
    private final List<ConsentNotice> notices;

    public ConfiguredConsentNotices(Map<ConsentPurpose, String> versions) {
        this.notices = versions.entrySet().stream().map(e -> new ConsentNotice(e.getKey(), e.getValue()))
                .sorted(java.util.Comparator.comparing(n -> n.purpose().ordinal())).toList();
    }

    @Override
    public List<ConsentNotice> current() {
        return notices;
    }
}
