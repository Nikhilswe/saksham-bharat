package in.sakshambharat.domain.consent;

import java.util.Collection;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.Map;

/** Same rule as {@code hasRequiredConsent()} in packages/contracts. */
public final class ConsentPolicy {
    private ConsentPolicy() {}

    /**
     * True when every required purpose has a granted record for the current notice version.
     * The latest record per purpose wins, so a withdrawal after a grant revokes.
     */
    public static boolean hasRequiredConsent(Collection<ConsentRecord> records, Collection<ConsentNotice> notices) {
        Map<ConsentPurpose, ConsentRecord> latest = new EnumMap<>(ConsentPurpose.class);
        records.stream().sorted(Comparator.comparing(ConsentRecord::at)).forEach(r -> latest.put(r.purpose(), r));
        return notices.stream().filter(ConsentNotice::required).allMatch(n -> {
            var r = latest.get(n.purpose());
            return r != null && r.granted() && r.noticeVersion().equals(n.version());
        });
    }
}
