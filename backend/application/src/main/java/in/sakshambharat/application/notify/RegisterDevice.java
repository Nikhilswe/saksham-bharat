package in.sakshambharat.application.notify;

import in.sakshambharat.application.shared.Caller;
import in.sakshambharat.domain.error.DomainException;
import in.sakshambharat.domain.port.DeviceRepository;
import jakarta.inject.Inject;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Registers a push token for the caller's device. */
public final class RegisterDevice {
    private static final Set<String> PLATFORMS = Set.of("ios", "android");

    private final DeviceRepository devices;

    @Inject
    public RegisterDevice(DeviceRepository devices) {
        this.devices = devices;
    }

    public void execute(Caller caller, String platform, String token) {
        if (!PLATFORMS.contains(platform)) throw DomainException.validation(Map.of("platform", List.of("ios or android")));
        if (token == null || token.isBlank()) throw DomainException.validation(Map.of("token", List.of("Required")));
        devices.upsert(new DeviceRepository.Device(caller.userId(), platform, token));
    }
}
