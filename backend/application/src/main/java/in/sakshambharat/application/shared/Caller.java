package in.sakshambharat.application.shared;

import in.sakshambharat.domain.error.DomainException;
import in.sakshambharat.domain.shared.Ids.UserId;
import in.sakshambharat.domain.user.Role;
import java.util.Set;

/** Who is calling a use case, resolved from the access token by the API. */
public record Caller(UserId userId, Set<Role> roles, String correlationId) {
    public Caller {
        roles = Set.copyOf(roles);
    }

    public void require(Role role) {
        if (!roles.contains(role) && !roles.contains(Role.ADMIN)) {
            throw DomainException.forbidden("Requires role " + role.wire());
        }
    }
}
