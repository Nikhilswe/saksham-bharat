package in.sakshambharat.api.routes;

import static in.sakshambharat.api.dto.Requests.required;

import com.google.inject.Inject;
import in.sakshambharat.api.dto.Requests;
import in.sakshambharat.api.dto.Responses;
import in.sakshambharat.api.http.Reply;
import in.sakshambharat.api.http.RouteGroup;
import in.sakshambharat.api.http.Router;
import in.sakshambharat.application.auth.RefreshSession;
import in.sakshambharat.application.auth.RequestOtp;
import in.sakshambharat.application.auth.VerifyOtp;
import in.sakshambharat.application.consent.Consents;
import in.sakshambharat.application.consent.DataRequests;
import in.sakshambharat.application.notify.RegisterDevice;
import in.sakshambharat.application.profile.GetProfile;
import in.sakshambharat.application.profile.UpdateProfile;
import in.sakshambharat.domain.error.DomainException;
import in.sakshambharat.domain.shared.LanguageCode;
import in.sakshambharat.domain.shared.WireEnum;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/** Sign-in, profile, DPDP consent and data rights, and push-device registration. */
public final class AccountRoutes implements RouteGroup {
    private final RequestOtp requestOtp;
    private final VerifyOtp verifyOtp;
    private final RefreshSession refresh;
    private final GetProfile getProfile;
    private final UpdateProfile updateProfile;
    private final Consents consents;
    private final DataRequests dataRequests;
    private final RegisterDevice registerDevice;

    @Inject
    AccountRoutes(RequestOtp requestOtp, VerifyOtp verifyOtp, RefreshSession refresh, GetProfile getProfile,
            UpdateProfile updateProfile, Consents consents, DataRequests dataRequests, RegisterDevice registerDevice) {
        this.requestOtp = requestOtp;
        this.verifyOtp = verifyOtp;
        this.refresh = refresh;
        this.getProfile = getProfile;
        this.updateProfile = updateProfile;
        this.consents = consents;
        this.dataRequests = dataRequests;
        this.registerDevice = registerDevice;
    }

    @Override
    public void register(Router r) {
        r.publicPost("/v1/auth/otp", ctx -> {
            var body = r.body(ctx, Requests.RequestOtp.class);
            return Reply.ok(Responses.OtpChallenge.of(requestOtp.execute(required(body.phone(), "phone"))));
        });
        r.publicPost("/v1/auth/otp/verify", ctx -> {
            var body = r.body(ctx, Requests.VerifyOtp.class);
            var result = verifyOtp.execute(required(body.phone(), "phone"), required(body.session(), "session"),
                    required(body.code(), "code"), languageOf(ctx.header("Accept-Language")),
                    ctx.attribute(in.sakshambharat.api.http.Headers.CORRELATION_ID));
            return Reply.ok(Responses.AuthTokens.of(result.tokens()));
        });
        r.publicPost("/v1/auth/refresh", ctx -> {
            var body = r.body(ctx, Requests.Refresh.class);
            return Reply.ok(Responses.AuthTokens.of(refresh.execute(required(body.refreshToken(), "refreshToken"))));
        });

        r.get("/v1/me", (ctx, caller) -> Reply.ok(Responses.Profile.of(getProfile.execute(caller))));
        r.patch("/v1/me", (ctx, caller) -> {
            var body = r.json().readTree(ctx.bodyAsBytes());
            var changes = new UpdateProfile.Changes(
                    nullableText(body, "name"),
                    body.has("language") ? Optional.of(WireEnum.fromWire(LanguageCode.class, body.get("language").asText()))
                            : Optional.empty(),
                    nullableText(body, "city"), nullableText(body, "ward"));
            return Reply.ok(Responses.Profile.of(updateProfile.execute(caller, changes)));
        });

        r.publicGet("/v1/consent/notices", ctx -> Reply.ok(Map.of("notices",
                consents.notices().stream().map(Responses.Notice::of).toList())));
        r.get("/v1/me/consents", (ctx, caller) -> Reply.ok(state(consents.state(caller.userId()))));
        r.post("/v1/me/consents", (ctx, caller) -> {
            var body = r.body(ctx, Requests.RecordConsent.class);
            var decisions = required(body.decisions(), "decisions").stream()
                    .map(d -> new Consents.Decision(required(d.purpose(), "purpose"),
                            required(d.noticeVersion(), "noticeVersion"), required(d.granted(), "granted")))
                    .toList();
            return Reply.ok(state(consents.record(caller, decisions)));
        });

        r.get("/v1/me/data-requests", (ctx, caller) -> Reply.ok(Map.of("items",
                dataRequests.list(caller).stream().map(Responses.DataRequestDto::of).toList())));
        r.post("/v1/me/data-requests", (ctx, caller) -> {
            var body = r.body(ctx, Requests.CreateDataRequest.class);
            return Reply.accepted(Responses.DataRequestDto.of(dataRequests.create(caller, required(body.kind(), "kind"))));
        });

        r.post("/v1/me/devices", (ctx, caller) -> {
            var body = r.body(ctx, Requests.RegisterDevice.class);
            registerDevice.execute(caller, required(body.platform(), "platform"), required(body.token(), "token"));
            return Reply.noContent();
        });
    }

    private static Responses.ConsentState state(Consents.State s) {
        return new Responses.ConsentState(s.notices().stream().map(Responses.Notice::of).toList(),
                s.records().stream().map(Responses.Consent::of).toList(), s.complete());
    }

    /** Absent → unchanged; null → cleared; text → set. */
    private static Optional<Optional<String>> nullableText(com.fasterxml.jackson.databind.JsonNode body, String field) {
        if (!body.has(field)) return Optional.empty();
        var node = body.get(field);
        if (node.isNull()) return Optional.of(Optional.empty());
        if (!node.isTextual() || node.asText().length() > 80) {
            throw DomainException.validation(Map.of(field, List.of("Text up to 80 characters, or null")));
        }
        return Optional.of(Optional.of(node.asText().strip()));
    }

    /** The account's first language comes from the app's Accept-Language; English if unsupported. */
    static LanguageCode languageOf(String acceptLanguage) {
        if (acceptLanguage == null || acceptLanguage.isBlank()) return LanguageCode.EN;
        var primary = acceptLanguage.split(",")[0].split("-")[0].strip().toLowerCase(java.util.Locale.ROOT);
        try {
            return WireEnum.fromWire(LanguageCode.class, primary);
        } catch (IllegalArgumentException e) {
            return LanguageCode.EN;
        }
    }
}
