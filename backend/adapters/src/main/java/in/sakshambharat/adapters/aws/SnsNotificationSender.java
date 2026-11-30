package in.sakshambharat.adapters.aws;

import com.fasterxml.jackson.databind.ObjectMapper;
import in.sakshambharat.domain.port.DeviceRepository.Device;
import in.sakshambharat.domain.port.NotificationSender;
import in.sakshambharat.platform.resilience.Resilience;
import java.io.IOException;
import java.util.Map;
import software.amazon.awssdk.services.sns.SnsClient;

/**
 * Push via SNS mobile platform applications (FCM for Android, APNs for iOS). The device token is
 * registered as a platform endpoint, and the payload carries a localisation key and parameters,
 * so the app renders the text in the citizen's language.
 */
public final class SnsNotificationSender implements NotificationSender {
    private final SnsClient sns;
    private final Map<String, String> platformArns;
    private final ObjectMapper json;
    private final Resilience resilience;

    public SnsNotificationSender(SnsClient sns, Map<String, String> platformArns, ObjectMapper json, Resilience resilience) {
        this.sns = sns;
        this.platformArns = Map.copyOf(platformArns);
        this.json = json;
        this.resilience = resilience;
    }

    @Override
    public void send(Device device, Notification n) {
        var platformArn = platformArns.get(device.platform());
        if (platformArn == null) throw new IllegalStateException("No SNS platform application for " + device.platform());
        resilience.run("sns", () -> {
            // CreatePlatformEndpoint is idempotent for the same token.
            var endpoint = sns.createPlatformEndpoint(b -> b.platformApplicationArn(platformArn).token(device.token()))
                    .endpointArn();
            sns.publish(b -> b.targetArn(endpoint).messageStructure("json").message(payload(device.platform(), n)));
        });
    }

    private String payload(String platform, Notification n) {
        Map<String, Object> data = Map.of("key", n.key(), "ref", n.complaintPublicRef(), "status", n.status());
        try {
            var inner = platform.equals("ios")
                    ? json.writeValueAsString(Map.of("aps", Map.of("alert", Map.of("loc-key", n.key(),
                            "loc-args", new String[] {n.complaintPublicRef()})), "data", data))
                    : json.writeValueAsString(Map.of("data", data));
            var key = platform.equals("ios") ? "APNS" : "GCM";
            return json.writeValueAsString(Map.of("default", n.key(), key, inner));
        } catch (IOException e) {
            throw new IllegalStateException("Cannot build push payload", e);
        }
    }
}
