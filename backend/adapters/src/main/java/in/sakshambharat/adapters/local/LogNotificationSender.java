package in.sakshambharat.adapters.local;

import in.sakshambharat.domain.port.DeviceRepository.Device;
import in.sakshambharat.domain.port.NotificationSender;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** Test environment: logs pushes instead of sending them. */
public final class LogNotificationSender implements NotificationSender {
    private static final Logger log = LoggerFactory.getLogger(LogNotificationSender.class);

    @Override
    public void send(Device device, Notification n) {
        log.info("push to {} device: {} for {}", device.platform(), n.key(), n.complaintPublicRef());
    }
}
