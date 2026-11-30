package in.sakshambharat.domain.port;

import in.sakshambharat.domain.port.DeviceRepository.Device;

/** Push delivery (SNS in beta/prod; logged in test). Copy is localised by the app from the key. */
public interface NotificationSender {
    record Notification(String key, String complaintPublicRef, String status) {}

    void send(Device device, Notification notification);
}
