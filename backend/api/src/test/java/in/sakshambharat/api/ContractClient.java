package in.sakshambharat.api;

import static org.assertj.core.api.Assertions.assertThat;

import com.atlassian.oai.validator.OpenApiInteractionValidator;
import com.atlassian.oai.validator.model.SimpleRequest;
import com.atlassian.oai.validator.model.SimpleResponse;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

/**
 * An HTTP client for tests that validates every request and response against the OpenAPI
 * document generated from packages/contracts. A response that drifts from the contract fails the
 * test, so the Java API and the app's zod schemas cannot disagree.
 */
final class ContractClient {
    record Reply(int status, JsonNode body, Map<String, String> headers) {}

    private final HttpClient http = HttpClient.newHttpClient();
    private final OpenApiInteractionValidator validator;
    private final ObjectMapper json;
    private final String baseUrl;
    private String accessToken;

    ContractClient(String baseUrl, String openApiJson, ObjectMapper json) {
        this.baseUrl = baseUrl;
        this.json = json;
        this.validator = OpenApiInteractionValidator.createForInlineApiSpecification(openApiJson).build();
    }

    void signIn(String token) {
        this.accessToken = token;
    }

    Reply get(String path) throws Exception {
        return send("GET", path, null, Map.of(), true);
    }

    /** Writes get a fresh Idempotency-Key unless the caller passes one. */
    Reply post(String path, Object body) throws Exception {
        return send("POST", path, body, Map.of("Idempotency-Key", UUID.randomUUID().toString()), true);
    }

    Reply patch(String path, Object body) throws Exception {
        return send("PATCH", path, body, Map.of("Idempotency-Key", UUID.randomUUID().toString()), true);
    }

    /** Sends without contract validation: for deliberately invalid requests. */
    Reply raw(String method, String path, Object body, Map<String, String> headers) throws Exception {
        return send(method, path, body, headers, false);
    }

    Reply withKey(String method, String path, Object body, String key) throws Exception {
        return send(method, path, body, Map.of("Idempotency-Key", key), true);
    }

    private Reply send(String method, String path, Object body, Map<String, String> extraHeaders, boolean validate)
            throws Exception {
        var bodyText = body == null ? null : json.writeValueAsString(body);
        var request = HttpRequest.newBuilder(URI.create(baseUrl + path))
                .method(method, bodyText == null ? HttpRequest.BodyPublishers.noBody()
                        : HttpRequest.BodyPublishers.ofString(bodyText));
        var headers = new LinkedHashMap<String, String>(extraHeaders);
        if (bodyText != null) headers.put("Content-Type", "application/json");
        // An explicit header models an anonymous, forged, or expired credential. Do not silently
        // replace it with the signed-in test session, or negative authentication tests pass for
        // the wrong reason.
        if (accessToken != null) headers.putIfAbsent("Authorization", "Bearer " + accessToken);
        headers.forEach(request::header);
        var response = http.send(request.build(), HttpResponse.BodyHandlers.ofString());

        if (validate) {
            var pathOnly = path.contains("?") ? path.substring(0, path.indexOf('?')) : path;
            var req = new SimpleRequest.Builder(method, pathOnly);
            headers.forEach(req::withHeader);
            if (path.contains("?")) {
                for (var pair : path.substring(path.indexOf('?') + 1).split("&")) {
                    var kv = pair.split("=", 2);
                    req.withQueryParam(kv[0], kv.length > 1 ? kv[1] : "");
                }
            }
            if (bodyText != null) req.withBody(bodyText);
            var res = SimpleResponse.Builder.status(response.statusCode());
            response.headers().firstValue("Content-Type").ifPresent(res::withContentType);
            if (!response.body().isEmpty()) res.withBody(response.body());
            var report = validator.validate(req.build(), res.build());
            assertThat(report.getMessages()).as("%s %s → %d violates the contract: %s", method, path,
                    response.statusCode(), response.body()).isEmpty();
        }
        var parsed = response.body().isEmpty() ? null : json.readTree(response.body());
        var responseHeaders = new LinkedHashMap<String, String>();
        response.headers().map().forEach((k, v) -> responseHeaders.put(k.toLowerCase(java.util.Locale.ROOT), v.getFirst()));
        return new Reply(response.statusCode(), parsed, responseHeaders);
    }

    HttpClient http() {
        return http;
    }
}
