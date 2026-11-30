package in.sakshambharat.domain.shared;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import in.sakshambharat.domain.billing.Entitlement;
import in.sakshambharat.domain.complaint.Actor;
import in.sakshambharat.domain.complaint.Category;
import in.sakshambharat.domain.complaint.Priority;
import in.sakshambharat.domain.consent.DataRequest;
import in.sakshambharat.domain.error.DomainException;
import in.sakshambharat.domain.error.ErrorCode;
import in.sakshambharat.domain.user.Role;
import in.sakshambharat.domain.user.User;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class ValueObjectsTest {

    @ParameterizedTest
    @ValueSource(strings = {"9876543210", "+91 98765 43210", "098765 43210"})
    void normalisesIndianMobilesToE164(String raw) {
        assertThat(PhoneNumber.parse(raw).e164()).isEqualTo("+919876543210");
    }

    @ParameterizedTest
    // Landlines can't receive the sign-in OTP: 011 2345 6789 is a Delhi number; 1234567890 starts with 1.
    @ValueSource(strings = {"12345", "+1 415 555 0100", "abc", "", "011 2345 6789", "+91 11 2345 6789", "1234567890"})
    void rejectsNonIndianInvalidOrLandlineNumbers(String raw) {
        assertThatThrownBy(() -> PhoneNumber.parse(raw)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void masksPhoneNumbersEverywhereTheyArePrinted() {
        var phone = PhoneNumber.parse("9876543210");
        assertThat(phone.masked()).isEqualTo("+91 ••••• •3210");
        assertThat(phone.toString()).isEqualTo(phone.masked()).doesNotContain("98765");
        assertThatThrownBy(() -> new PhoneNumber("+14155550100")).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> PhoneNumber.parse(null)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void coarsensLocationToRoughlyOneKilometre() {
        var p = new GeoPoint(28.613912, 77.209034, 5).coarse();
        assertThat(p.lat()).isEqualTo(28.61);
        assertThat(p.lng()).isEqualTo(77.21);
        assertThatThrownBy(() -> new GeoPoint(91, 0, 0)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new GeoPoint(0, 181, 0)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new GeoPoint(0, 0, -1)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void wireNamesMatchTheContracts() {
        assertThat(Category.WATER_SUPPLY.wire()).isEqualTo("water_supply");
        assertThat(Priority.URGENT.wire()).isEqualTo("urgent");
        assertThat(Actor.PORTAL.wire()).isEqualTo("portal");
        assertThat(LanguageCode.KOK.wire()).isEqualTo("kok");
        assertThat(LanguageCode.values()).hasSize(23);
        assertThat(Role.OPS_AGENT.wire()).isEqualTo("ops_agent");
        assertThat(Entitlement.SOCIETY.wire()).isEqualTo("society");
        assertThat(DataRequest.Kind.EXPORT.wire()).isEqualTo("export");
        assertThat(DataRequest.Status.IN_PROGRESS.wire()).isEqualTo("in_progress");
        assertThat(ErrorCode.NOT_FOUND.wire()).isEqualTo("NOT_FOUND");
        assertThat(WireEnum.fromWire(Category.class, "parks_trees")).isEqualTo(Category.PARKS_TREES);
        assertThatThrownBy(() -> WireEnum.fromWire(Category.class, "teapot")).hasMessageContaining("Unknown Category");
    }

    @Test
    void typedIdsRoundTripThroughStrings() {
        var id = UUID.randomUUID().toString();
        assertThat(Ids.UserId.of(id).toString()).isEqualTo(id);
        assertThat(Ids.ComplaintId.of(id).toString()).isEqualTo(id);
        assertThat(Ids.MediaId.of(id).toString()).isEqualTo(id);
    }

    @Test
    void usersDefaultToTheCitizenRole() {
        var user = new User(new Ids.UserId(UUID.randomUUID()), "sub", PhoneNumber.parse("9876543210"), Optional.empty(),
                LanguageCode.HI, Optional.empty(), Optional.empty(), Set.of(), Instant.EPOCH);
        assertThat(user.has(Role.CITIZEN)).isTrue();
        var renamed = user.withProfile(Optional.of("Asha"), LanguageCode.EN, Optional.of("delhi"), Optional.empty());
        assertThat(renamed.name()).contains("Asha");
        assertThat(renamed.roles()).containsExactly(Role.CITIZEN);
    }

    @Test
    void domainExceptionsCarryCodesAndFieldErrors() {
        assertThat(DomainException.validation(Map.of("title", List.of("too short"))).fieldErrors()).containsKey("title");
        assertThat(DomainException.conflict("x").code()).isEqualTo(ErrorCode.CONFLICT);
        assertThat(DomainException.forbidden("x").code()).isEqualTo(ErrorCode.FORBIDDEN);
        assertThat(DomainException.unauthenticated("x").code()).isEqualTo(ErrorCode.UNAUTHENTICATED);
        assertThat(DomainException.notFound("Thing").getMessage()).isEqualTo("Thing not found");
    }
}
