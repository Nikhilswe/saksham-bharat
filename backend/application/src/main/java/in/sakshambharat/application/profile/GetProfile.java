package in.sakshambharat.application.profile;

import in.sakshambharat.application.shared.Caller;
import in.sakshambharat.domain.error.DomainException;
import in.sakshambharat.domain.port.UserRepository;
import in.sakshambharat.domain.user.User;
import jakarta.inject.Inject;

public final class GetProfile {
    private final UserRepository users;

    @Inject
    public GetProfile(UserRepository users) {
        this.users = users;
    }

    public User execute(Caller caller) {
        return users.findById(caller.userId()).orElseThrow(() -> DomainException.notFound("Profile"));
    }
}
