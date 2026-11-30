package in.sakshambharat.domain.user;

import in.sakshambharat.domain.shared.Ids.UserId;
import in.sakshambharat.domain.shared.LanguageCode;
import in.sakshambharat.domain.shared.PhoneNumber;
import java.time.Instant;
import java.util.EnumSet;
import java.util.Optional;
import java.util.Set;

/** A Saksham account. The full phone number never leaves auth and storage; responses mask it. */
public record User(
        UserId id,
        String authSubject,
        PhoneNumber phone,
        Optional<String> name,
        LanguageCode language,
        Optional<String> city,
        Optional<String> ward,
        Set<Role> roles,
        Instant createdAt) {

    public User {
        roles = roles.isEmpty() ? EnumSet.of(Role.CITIZEN) : EnumSet.copyOf(roles);
    }

    public boolean has(Role role) {
        return roles.contains(role);
    }

    public User withProfile(Optional<String> newName, LanguageCode newLanguage, Optional<String> newCity, Optional<String> newWard) {
        return new User(id, authSubject, phone, newName, newLanguage, newCity, newWard, roles, createdAt);
    }
}
