package in.sakshambharat.domain.port;

import in.sakshambharat.domain.shared.Ids.UserId;
import in.sakshambharat.domain.user.User;
import java.util.Optional;

public interface UserRepository {
    Optional<User> findById(UserId id);

    Optional<User> findByAuthSubject(String subject);

    void insert(User user);

    void update(User user);

    /** DPDP deletion: erases personal fields and de-links the account (complaints stay anonymised). */
    void anonymise(UserId id);
}
