package in.sakshambharat.application;

import static in.sakshambharat.application.Errors.assertCode;
import static org.assertj.core.api.Assertions.assertThat;

import in.sakshambharat.application.consent.Consents;
import in.sakshambharat.application.profile.UpdateProfile;
import in.sakshambharat.application.shared.Caller;
import in.sakshambharat.domain.consent.ConsentPurpose;
import in.sakshambharat.domain.consent.DataRequest;
import in.sakshambharat.domain.error.ErrorCode;
import in.sakshambharat.domain.shared.Ids.UserId;
import in.sakshambharat.domain.shared.LanguageCode;
import in.sakshambharat.domain.user.Role;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

/** Sign-in, profile, consent and DPDP data requests. */
class AccountTest {
    private final TestWorld w = new TestWorld();

    @AfterEach
    void close() {
        w.close();
    }

    @Test
    void signInCreatesTheAccountOnceAndAuditsIt() {
        var challenge = w.requestOtp.execute("98765 43210");
        assertThat(challenge.codeLength()).isEqualTo(6);

        var first = w.verifyOtp.execute("9876543210", challenge.session(), "123456", LanguageCode.HI, "c");
        var second = w.verifyOtp.execute("9876543210", challenge.session(), "123456", LanguageCode.HI, "c");

        assertThat(first.newUser()).isTrue();
        assertThat(second.newUser()).isFalse();
        assertThat(second.user().id()).isEqualTo(first.user().id());
        assertThat(w.users.byId).hasSize(1);
        assertThat(w.audit.actions()).containsExactly("user.signed_up");
    }

    @Test
    void rejectsBadPhonesAndBadCodes() {
        assertCode(ErrorCode.VALIDATION_FAILED, () -> w.requestOtp.execute("+1 415 555 0100"));
        assertCode(ErrorCode.UNAUTHENTICATED, () -> w.verifyOtp.execute("9876543210", "s", "000000", LanguageCode.EN, "c"));
    }

    @Test
    void authenticatesTokensToKnownAccountsOnly() {
        var signedIn = w.verifyOtp.execute("9876543210", "s", "123456", LanguageCode.EN, "c");
        var caller = w.authenticate.execute("valid:" + signedIn.user().authSubject(), "corr");
        assertThat(caller.userId()).isEqualTo(signedIn.user().id());
        assertThat(caller.correlationId()).isEqualTo("corr");
        assertCode(ErrorCode.UNAUTHENTICATED, () -> w.authenticate.execute("valid:nobody", "corr"));
        assertCode(ErrorCode.UNAUTHENTICATED, () -> w.authenticate.execute("forged", "corr"));
        assertThat(w.refresh.execute("r").accessToken()).isEqualTo("access-2");
    }

    @Test
    void updatesProfileAndAuditsOnlyChangedFields() {
        var caller = w.citizen();
        var updated = w.updateProfile.execute(caller, new UpdateProfile.Changes(Optional.of(Optional.of("Asha")),
                Optional.of(LanguageCode.HI), Optional.empty(), Optional.of(Optional.of("Ward 12"))));

        assertThat(updated.name()).contains("Asha");
        assertThat(updated.ward()).contains("Ward 12");
        var entry = w.audit.entries.getLast();
        assertThat(entry.action()).isEqualTo("profile.updated");
        assertThat(entry.after()).containsOnlyKeys("name", "ward"); // language unchanged (HI → HI)

        w.updateProfile.execute(caller, new UpdateProfile.Changes(Optional.empty(), Optional.empty(), Optional.empty(),
                Optional.empty()));
        assertThat(w.audit.entries).hasSize(1); // no-op update writes no audit entry
        assertCode(ErrorCode.NOT_FOUND, () -> w.getProfile.execute(
                new Caller(new UserId(UUID.randomUUID()), Set.of(Role.CITIZEN), "c")));
    }

    @Test
    void consentIsRequiredRecordedAndVersionChecked() {
        var caller = w.citizenWithoutConsent();
        assertThat(w.consents.notices()).hasSize(5);
        assertThat(w.consents.state(caller.userId()).complete()).isFalse();
        assertCode(ErrorCode.CONSENT_REQUIRED, () -> w.consents.requireComplete(caller.userId()));

        var decisions = Arrays.stream(ConsentPurpose.values())
                .map(p -> new Consents.Decision(p, Fakes.Notices.VERSION, p.required())).toList();
        var state = w.consents.record(caller, decisions);

        assertThat(state.complete()).isTrue();
        assertThat(w.audit.actions()).contains("consent.granted", "consent.withdrawn");
        assertCode(ErrorCode.CONFLICT, () -> w.consents.record(caller,
                List.of(new Consents.Decision(ConsentPurpose.LOCATION, "2025-01-01", true))));
        assertCode(ErrorCode.VALIDATION_FAILED, () -> w.consents.record(caller, List.of()));
    }

    @Test
    void exportsAndDeletesOnRequest() {
        var caller = w.citizen();
        w.draftReady(caller);
        var export = w.dataRequests.create(caller, DataRequest.Kind.EXPORT);
        var delete = w.dataRequests.create(caller, DataRequest.Kind.DELETE);
        assertThat(w.dataRequests.list(caller)).hasSize(2);

        assertThat(w.processDataRequests.execute(10, "c")).isEqualTo(2);

        var document = w.exports.documents.get(export.id());
        assertThat(document).containsKeys("profile", "consents", "complaints");
        assertThat((List<?>) document.get("complaints")).hasSize(1);
        assertThat(w.users.anonymised).containsExactly(caller.userId());
        assertThat(w.consentRepo.requests.get(delete.id()).status()).isEqualTo(DataRequest.Status.COMPLETED);
        assertThat(w.consentRepo.requests.get(export.id()).completedAt()).isPresent();
    }

    @Test
    void aFailedDataRequestDoesNotBlockTheOthers() {
        var ghost = new Caller(new UserId(UUID.randomUUID()), Set.of(Role.CITIZEN), "c"); // no profile: export fails
        var real = w.citizen();
        w.dataRequests.create(ghost, DataRequest.Kind.EXPORT);
        w.dataRequests.create(real, DataRequest.Kind.DELETE);
        assertThat(w.processDataRequests.execute(10, "c")).isEqualTo(1);
    }
}
