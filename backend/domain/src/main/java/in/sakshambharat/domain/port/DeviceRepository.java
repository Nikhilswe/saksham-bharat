package in.sakshambharat.domain.port;

import in.sakshambharat.domain.shared.Ids.UserId;
import java.util.List;

/** Push-notification device registrations. */
public interface DeviceRepository {
    record Device(UserId user, String platform, String token) {}

    void upsert(Device device);

    List<Device> findByUser(UserId user);
}
