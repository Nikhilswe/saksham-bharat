package in.sakshambharat.adapters.messaging;

import com.fasterxml.jackson.databind.ObjectMapper;
import in.sakshambharat.domain.complaint.ComplaintStatus;
import in.sakshambharat.domain.event.DomainEvent;
import in.sakshambharat.domain.shared.Ids.ComplaintId;
import in.sakshambharat.domain.shared.Ids.UserId;
import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;

/**
 * Serialises domain events for the outbox and queues as small, versioned JSON messages
 * ({@code {"type": "...", "v": 1, ...}}), so producers and consumers can evolve independently.
 */
public final class EventCodec {
    private static final int VERSION = 1;

    private final ObjectMapper json;

    public EventCodec(ObjectMapper json) {
        this.json = json;
    }

    public String encode(DomainEvent event) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("v", VERSION);
        body.put("complaintId", event.complaintId().toString());
        switch (event) {
            case DomainEvent.DraftRequested e -> {
                body.put("type", "draft_requested");
                e.extraAudioMediaId().ifPresent(a -> body.put("extraAudioMediaId", a));
            }
            case DomainEvent.ComplaintSubmitted e -> body.put("type", "complaint_submitted");
            case DomainEvent.StatusChanged e -> {
                body.put("type", "status_changed");
                body.put("owner", e.owner().toString());
                body.put("status", e.status().wire());
            }
        }
        try {
            return json.writeValueAsString(body);
        } catch (IOException e) {
            throw new IllegalStateException("Cannot encode " + event, e);
        }
    }

    public DomainEvent decode(String message) {
        try {
            var node = json.readTree(message);
            var id = ComplaintId.of(node.path("complaintId").asText());
            return switch (node.path("type").asText()) {
                case "draft_requested" -> new DomainEvent.DraftRequested(id,
                        Optional.ofNullable(node.get("extraAudioMediaId")).map(n -> n.asText()));
                case "complaint_submitted" -> new DomainEvent.ComplaintSubmitted(id);
                case "status_changed" -> new DomainEvent.StatusChanged(id, UserId.of(node.path("owner").asText()),
                        ComplaintStatus.valueOf(node.path("status").asText()));
                default -> throw new IllegalArgumentException("Unknown event type: " + node.path("type").asText());
            };
        } catch (IOException e) {
            throw new IllegalArgumentException("Malformed event message", e);
        }
    }
}
