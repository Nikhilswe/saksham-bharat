package in.sakshambharat.adapters.ai;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import in.sakshambharat.domain.error.DomainException;
import in.sakshambharat.domain.error.ErrorCode;
import java.io.IOException;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;

/**
 * Shared JSON-over-HTTP plumbing for AI providers: one client, request timeouts, and status
 * handling (5xx and 429 are retryable failures; other 4xx are our bug and are not retried).
 */
final class Http {
    private final HttpClient client;
    private final ObjectMapper json;
    private final Duration timeout;

    Http(ObjectMapper json, Duration timeout) {
        this.client = HttpClient.newBuilder().connectTimeout(timeout).build();
        this.json = json;
        this.timeout = timeout;
    }

    HttpRequest.Builder request(java.net.URI uri) {
        return HttpRequest.newBuilder(uri).timeout(timeout);
    }

    JsonNode send(HttpRequest request, String provider) {
        try {
            var response = client.send(request, HttpResponse.BodyHandlers.ofString());
            var status = response.statusCode();
            if (status == 429 || status >= 500) throw new IllegalStateException(provider + " returned " + status);
            if (status >= 400) {
                throw DomainException.of(ErrorCode.UPSTREAM_UNAVAILABLE, provider + " rejected the request (" + status + ")");
            }
            return json.readTree(response.body());
        } catch (IOException e) {
            throw new IllegalStateException(provider + " call failed", e);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(provider + " call interrupted", e);
        }
    }

    ObjectMapper json() {
        return json;
    }
}
