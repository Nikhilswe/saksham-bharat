package in.sakshambharat.domain.consent;

import static in.sakshambharat.domain.Fixtures.NOW;
import static in.sakshambharat.domain.Fixtures.OWNER;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class ConsentPolicyTest {
    private static final String V = "2026-11-28";
    private static final List<ConsentNotice> NOTICES =
            Arrays.stream(ConsentPurpose.values()).map(p -> new ConsentNotice(p, V)).toList();

    private static ConsentRecord record(ConsentPurpose p, boolean granted, String version, long secondsLater) {
        return new ConsentRecord(UUID.randomUUID(), OWNER, p, version, granted, NOW.plusSeconds(secondsLater));
    }

    private static List<ConsentRecord> grantRequired(String version) {
        return Arrays.stream(ConsentPurpose.values()).filter(ConsentPurpose::required)
                .map(p -> record(p, true, version, 0)).toList();
    }

    @Test
    void requiresEveryRequiredPurposeButNotOptionalOnes() {
        assertThat(ConsentPolicy.hasRequiredConsent(grantRequired(V), NOTICES)).isTrue();
        assertThat(ConsentPolicy.hasRequiredConsent(grantRequired(V).subList(1, 3), NOTICES)).isFalse();
    }

    @Test
    void aLaterWithdrawalRevokes() {
        var records = new ArrayList<>(grantRequired(V));
        records.add(record(ConsentPurpose.LOCATION, false, V, 60));
        assertThat(ConsentPolicy.hasRequiredConsent(records, NOTICES)).isFalse();
    }

    @Test
    void asksAgainWhenANoticeVersionChanges() {
        assertThat(ConsentPolicy.hasRequiredConsent(grantRequired("2026-01-01"), NOTICES)).isFalse();
    }

    @Test
    void validatesNoticeVersions() {
        assertThat(new ConsentNotice(ConsentPurpose.LOCATION, "2026-11-28.1").required()).isTrue();
        assertThatThrownBy(() -> new ConsentNotice(ConsentPurpose.LOCATION, "v1")).isInstanceOf(IllegalArgumentException.class);
    }
}
