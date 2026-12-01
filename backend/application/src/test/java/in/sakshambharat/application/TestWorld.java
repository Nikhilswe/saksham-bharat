package in.sakshambharat.application;

import in.sakshambharat.application.auth.Authenticate;
import in.sakshambharat.application.auth.RefreshSession;
import in.sakshambharat.application.auth.RequestOtp;
import in.sakshambharat.application.auth.VerifyOtp;
import in.sakshambharat.application.billing.BuyPlan;
import in.sakshambharat.application.billing.HandleBillingWebhook;
import in.sakshambharat.application.billing.Subscriptions;
import in.sakshambharat.application.complaint.CitizenActions;
import in.sakshambharat.application.complaint.ComplaintStore;
import in.sakshambharat.application.complaint.CreateComplaint;
import in.sakshambharat.application.complaint.Departments;
import in.sakshambharat.application.complaint.ReadComplaints;
import in.sakshambharat.application.consent.Consents;
import in.sakshambharat.application.consent.DataRequests;
import in.sakshambharat.application.consent.ProcessDataRequests;
import in.sakshambharat.application.media.PurgeMedia;
import in.sakshambharat.application.filing.FileComplaint;
import in.sakshambharat.application.filing.TrackComplaints;
import in.sakshambharat.application.media.Uploads;
import in.sakshambharat.application.notify.NotifyCitizen;
import in.sakshambharat.application.notify.RegisterDevice;
import in.sakshambharat.application.pipeline.AiCalls;
import in.sakshambharat.application.pipeline.DraftComplaint;
import in.sakshambharat.application.pipeline.SpeechStage;
import in.sakshambharat.application.pipeline.VisionStage;
import in.sakshambharat.application.profile.GetProfile;
import in.sakshambharat.application.profile.UpdateProfile;
import in.sakshambharat.application.shared.Auditor;
import in.sakshambharat.application.shared.Caller;
import in.sakshambharat.application.shared.RecordClientEvents;
import in.sakshambharat.application.shared.Settings;
import in.sakshambharat.domain.billing.Entitlement;
import in.sakshambharat.domain.complaint.Category;
import in.sakshambharat.domain.complaint.Priority;
import in.sakshambharat.domain.consent.ConsentPurpose;
import in.sakshambharat.domain.consent.ConsentRecord;
import in.sakshambharat.domain.error.DomainException;
import in.sakshambharat.domain.media.MediaKind;
import in.sakshambharat.domain.media.MediaUpload;
import in.sakshambharat.domain.port.AuthProvider;
import in.sakshambharat.domain.port.BillingProvider;
import in.sakshambharat.domain.port.LlmProvider;
import in.sakshambharat.domain.port.MediaProcessor;
import in.sakshambharat.domain.port.NotificationSender;
import in.sakshambharat.domain.port.PortalAdapter;
import in.sakshambharat.domain.port.SpeechProvider;
import in.sakshambharat.domain.port.TokenVerifier;
import in.sakshambharat.domain.port.TranslationProvider;
import in.sakshambharat.domain.shared.GeoPoint;
import in.sakshambharat.domain.shared.Ids.MediaId;
import in.sakshambharat.domain.shared.Ids.UserId;
import in.sakshambharat.domain.shared.LanguageCode;
import in.sakshambharat.domain.shared.PhoneNumber;
import in.sakshambharat.domain.shared.Place;
import in.sakshambharat.domain.user.Role;
import in.sakshambharat.domain.user.User;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Wires every use case to in-memory ports and scripted providers by plain constructor injection.
 * Each test creates a fresh world, then changes only the behaviour it is about.
 */
public final class TestWorld implements AutoCloseable {
    public static final Instant NOW = Instant.parse("2026-11-28T09:30:00Z");
    public static final Place DELHI = new Place(new GeoPoint(28.6139, 77.209, 8), Optional.of("Ward 12"),
            Optional.of("Delhi"), Optional.empty());

    // ---- ports ------------------------------------------------------------------------------
    public final Fakes.Tx tx = new Fakes.Tx();
    public final Fakes.Users users = new Fakes.Users();
    public final Fakes.Complaints complaints = new Fakes.Complaints();
    public final Fakes.Media media = new Fakes.Media(complaints);
    public final Fakes.Storage storage = new Fakes.Storage();
    public final Fakes.Consents consentRepo = new Fakes.Consents();
    public final Fakes.Departments departmentRepo = new Fakes.Departments();
    public final Fakes.Audit audit = new Fakes.Audit();
    public final Fakes.Events outbox = new Fakes.Events();
    public final Fakes.Devices devices = new Fakes.Devices();
    public final Fakes.Billing billing = new Fakes.Billing();
    public final Fakes.Exports exports = new Fakes.Exports();
    public final MutableClock clock = new MutableClock(NOW);
    public final Fakes.RecordedMetrics metrics = new Fakes.RecordedMetrics();
    public final ExecutorService io = Executors.newVirtualThreadPerTaskExecutor();
    private final AtomicInteger idCounter = new AtomicInteger();

    // ---- scripted providers -------------------------------------------------------------------
    public final Scripted scripted = new Scripted();

    // ---- settings (what config would provide) ------------------------------------------------
    public final Settings.Complaints complaintSettings = new Settings.Complaints(
            Map.of(Priority.LOW, Duration.ofDays(14), Priority.MEDIUM, Duration.ofDays(7), Priority.HIGH,
                    Duration.ofDays(3), Priority.URGENT, Duration.ofDays(1)), Duration.ofDays(2), 20, 50);
    public final Settings.Media mediaSettings =
            new Settings.Media(5, Duration.ofMinutes(15), Duration.ofDays(90), Duration.ofDays(7));
    public final Settings.Cities cities = new Settings.Cities(java.util.List.of(
            new Settings.Cities.City("delhi", 28.40, 28.89, 76.83, 77.35)));
    public final Settings.Quotas quotas = new Settings.Quotas(Map.of(Entitlement.FREE, 3, Entitlement.PLUS, 50,
            Entitlement.SOCIETY, 500, Entitlement.BUSINESS, 2000));
    public final Settings.Ai aiSettings = new Settings.Ai("draft.v1", 0.6, 4);
    public final Settings.Vision visionSettings = new Settings.Vision(Map.of("Street Light", Category.STREETLIGHT,
            "Pothole", Category.ROADS, "Garbage", Category.GARBAGE), 0.6, 3);

    // ---- use cases ---------------------------------------------------------------------------
    public final Auditor auditor = new Auditor(audit, clock);
    public final Consents consents = new Consents(new Fakes.Notices(), consentRepo, tx, auditor, clock, this::nextId);
    public final ComplaintStore store = new ComplaintStore(complaints, outbox, media, tx);
    public final RequestOtp requestOtp = new RequestOtp(scripted.auth);
    public final VerifyOtp verifyOtp = new VerifyOtp(scripted.auth, users, tx, auditor, clock, this::nextId);
    public final RefreshSession refresh = new RefreshSession(scripted.auth);
    public final Authenticate authenticate = new Authenticate(scripted.tokens, users);
    public final GetProfile getProfile = new GetProfile(users);
    public final UpdateProfile updateProfile = new UpdateProfile(users, getProfile, tx, auditor);
    public final DataRequests dataRequests = new DataRequests(consentRepo, tx, auditor, clock, this::nextId);
    public final PurgeMedia purgeMedia = new PurgeMedia(media, storage, mediaSettings, auditor, metrics, clock);
    public final ProcessDataRequests processDataRequests =
            new ProcessDataRequests(consentRepo, users, complaints, exports, purgeMedia, tx, auditor, clock);
    public final Uploads uploads = new Uploads(media, storage, consents, mediaSettings, clock);
    public final CreateComplaint createComplaint = new CreateComplaint(complaints, media, billing, consents, outbox, tx,
            auditor, quotas, cities, metrics, clock, this::nextId);
    public final ReadComplaints readComplaints = new ReadComplaints(store, complaints, complaintSettings);
    public final CitizenActions actions = new CitizenActions(store, departmentRepo, media, auditor, metrics, clock);
    public final Departments departments = new Departments(departmentRepo);
    public final AiCalls aiCalls = new AiCalls(audit, metrics, clock);
    public final SpeechStage speech = new SpeechStage(List.of(scripted.primarySpeech, scripted.fallbackSpeech),
            List.of(scripted.primarySpeech, scripted.fallbackSpeech), scripted.translation, aiCalls, metrics, io);
    public final VisionStage vision =
            new VisionStage(scripted.moderator, scripted.detector, visionSettings, aiCalls, metrics, io);
    public final DraftComplaint pipeline = new DraftComplaint(store, media, storage, scripted.processor, speech, vision,
            scripted.llm, departmentRepo, auditor, aiSettings, aiCalls, io, metrics, clock);
    public final FileComplaint fileComplaint =
            new FileComplaint(store, scripted.portal, auditor, complaintSettings, metrics, clock);
    public final TrackComplaints tracker = new TrackComplaints(complaints, store, scripted.portal, tx, auditor,
            complaintSettings, io, metrics, clock);
    public final NotifyCitizen notify = new NotifyCitizen(complaints, devices, consentRepo, scripted.sender, io, metrics);
    public final RegisterDevice registerDevice = new RegisterDevice(devices);
    public final HandleBillingWebhook billingWebhook = new HandleBillingWebhook(scripted.billing, billing, tx, auditor);
    public final Settings.Plans plans = new Settings.Plans(Map.of(Entitlement.PLUS, 49L, Entitlement.SOCIETY, 499L,
            Entitlement.BUSINESS, 1999L), Duration.ofDays(30));
    public final Subscriptions subscriptions = new Subscriptions(billing, complaints, quotas, plans, clock);
    public final BuyPlan buyPlan =
            new BuyPlan(scripted.billing, billing, subscriptions, plans, tx, auditor, metrics, clock, this::nextId);
    public final RecordClientEvents clientEvents = new RecordClientEvents(audit);

    public UUID nextId() {
        return new UUID(0, idCounter.incrementAndGet());
    }

    @Override
    public void close() {
        io.shutdownNow();
    }

    // ---- helpers for arranging scenarios -----------------------------------------------------

    /** A signed-up citizen who has granted every consent. */
    public Caller citizen() {
        var id = new UserId(nextId());
        users.insert(new User(id, "sub-" + id, PhoneNumber.parse("9876543210"), Optional.empty(), LanguageCode.HI,
                Optional.empty(), Optional.empty(), Set.of(Role.CITIZEN), NOW));
        Arrays.stream(ConsentPurpose.values()).forEach(p -> consentRepo.records.add(
                new ConsentRecord(nextId(), id, p, Fakes.Notices.VERSION, true, NOW)));
        return new Caller(id, Set.of(Role.CITIZEN), "corr-1");
    }

    public Caller citizenWithoutConsent() {
        var id = new UserId(nextId());
        users.insert(new User(id, "sub-" + id, PhoneNumber.parse("9876543211"), Optional.empty(), LanguageCode.EN,
                Optional.empty(), Optional.empty(), Set.of(Role.CITIZEN), NOW));
        return new Caller(id, Set.of(Role.CITIZEN), "corr-2");
    }

    /** A completed upload owned by {@code caller}. */
    public MediaId uploaded(Caller caller, MediaKind kind) {
        var id = new MediaId(nextId());
        var mime = kind.mimeTypes().stream().sorted().findFirst().orElseThrow();
        var duration = kind.maxDurationMs().map(max -> 10_000L);
        media.insert(new MediaUpload(id, caller.userId(), kind, mime, 10, duration, "a".repeat(64),
                "media/" + caller.userId() + "/" + id, "upload-" + id, MediaUpload.Status.COMPLETED, NOW));
        return id;
    }

    /** A complaint drafted by the pipeline and ready for the citizen. */
    public in.sakshambharat.domain.complaint.Complaint draftReady(Caller caller) {
        var complaint = createComplaint.execute(caller,
                new CreateComplaint.Input(List.of(uploaded(caller, MediaKind.VIDEO)), DELHI, NOW));
        pipeline.execute(complaint.id(), Optional.empty(), "corr");
        return complaints.byId.get(complaint.id());
    }

    /** A complaint the portal has registered. */
    public in.sakshambharat.domain.complaint.Complaint filed(Caller caller) {
        var ready = draftReady(caller);
        actions.submit(caller, ready.id(), ready.requireDraft().version());
        fileComplaint.execute(ready.id(), "corr");
        return complaints.byId.get(ready.id());
    }

    /** A clock tests can move forward. */
    public static final class MutableClock extends Clock {
        private Instant now;

        MutableClock(Instant now) {
            this.now = now;
        }

        public void advance(Duration d) {
            now = now.plus(d);
        }

        @Override
        public synchronized Instant instant() {
            return now;
        }

        @Override
        public java.time.ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(java.time.ZoneId zone) {
            return this;
        }
    }

    /** Providers whose behaviour each test can script. */
    public static final class Scripted {
        public String otp = "123456";
        public final AuthProvider auth = new AuthProvider() {
            public Challenge startSignIn(PhoneNumber phone) {
                return new Challenge("session-" + phone.e164(), NOW.plusSeconds(30), 6);
            }

            public SignedIn completeSignIn(PhoneNumber phone, String session, String code) {
                if (!code.equals(otp)) throw DomainException.unauthenticated("Wrong code");
                return new SignedIn("sub-" + phone.e164(), new Tokens("access", "refresh", NOW.plusSeconds(3600)));
            }

            public Tokens refresh(String refreshToken) {
                return new Tokens("access-2", refreshToken, NOW.plusSeconds(3600));
            }
        };
        public final TokenVerifier tokens = token -> {
            if (!token.startsWith("valid:")) throw DomainException.unauthenticated("Bad token");
            return token.substring("valid:".length());
        };

        public byte[] extractedAudio = {9, 9};
        public static final byte[] KEYFRAME = {7};
        public final List<String> convertedVoice = java.util.Collections.synchronizedList(new ArrayList<>());
        public final MediaProcessor processor = new MediaProcessor() {
            public Extracted extract(byte[] video, String mime, int n) {
                return new Extracted(extractedAudio, List.of(KEYFRAME));
            }

            public byte[] toSpeechAudio(byte[] audio, String mime) {
                convertedVoice.add(mime);
                return audio;
            }
        };

        public List<String> unsafeLabels = List.of();
        public final in.sakshambharat.domain.port.ImageModerator moderator = new in.sakshambharat.domain.port.ImageModerator() {
            public String name() { return "moderation-mock"; }

            public Verdict moderate(byte[] image) { return new Verdict(unsafeLabels.isEmpty(), unsafeLabels); }
        };
        public List<in.sakshambharat.domain.port.IssueDetector.Label> detected =
                List.of(new in.sakshambharat.domain.port.IssueDetector.Label("Street Light", 0.93));
        public final List<Integer> detectedImageSizes = java.util.Collections.synchronizedList(new ArrayList<>());
        public final in.sakshambharat.domain.port.IssueDetector detector = new in.sakshambharat.domain.port.IssueDetector() {
            public String name() { return "vision-mock"; }

            public List<Label> detect(byte[] image) {
                detectedImageSizes.add(image.length);
                return detected;
            }
        };

        public RuntimeException primaryFailure;
        public SpeechProvider.Transcription transcription =
                new SpeechProvider.Transcription(LanguageCode.HI, "बत्ती 3 दिन से खराब है",
                        java.util.OptionalDouble.of(0.9), "stt-1");
        public final List<String> speechCalls = java.util.Collections.synchronizedList(new ArrayList<>());
        public final SpeechProvider primarySpeech = speech("primary", true);
        public final SpeechProvider fallbackSpeech = speech("fallback", false);

        private SpeechProvider speech(String name, boolean canFail) {
            return new SpeechProvider() {
                public String name() { return name; }

                public Transcription transcribe(byte[] wav, Optional<LanguageCode> hint) {
                    speechCalls.add(name);
                    if (canFail && primaryFailure != null) throw primaryFailure;
                    return transcription;
                }
            };
        }

        public final List<String> translated = java.util.Collections.synchronizedList(new ArrayList<>());
        public final TranslationProvider translation = new TranslationProvider() {
            public String name() { return "translate-mock"; }

            public String toEnglish(String text, LanguageCode from) {
                translated.add(text);
                return "The streetlight has been broken for 3 days";
            }
        };

        public LlmProvider.DraftSuggestion suggestion = new LlmProvider.DraftSuggestion(
                "Streetlight broken for 3 days", "The streetlight near the lane has been broken for 3 days.",
                Category.STREETLIGHT, Priority.HIGH, 0.9, "llm-1");
        public String chosenDepartment = "jal-board";
        public volatile LlmProvider.DraftInput lastDraftInput;
        public final LlmProvider llm = new LlmProvider() {
            public String name() { return "llm-mock"; }

            public DraftSuggestion draft(DraftInput input) {
                lastDraftInput = input;
                return suggestion;
            }

            public String chooseDepartment(DraftSuggestion d, List<String> candidates, String promptVersion) {
                return chosenDepartment;
            }
        };

        public PortalAdapter.FilingOutcome filingOutcome = new PortalAdapter.FilingOutcome.Filed("PG-0001");
        public PortalAdapter.PortalStatus portalStatus =
                new PortalAdapter.PortalStatus(PortalAdapter.PortalState.UNCHANGED, Optional.empty());
        public RuntimeException portalFailure;
        public final List<String> followUps = java.util.Collections.synchronizedList(new ArrayList<>());
        public final PortalAdapter portal = new PortalAdapter() {
            public String name() { return "portal-mock"; }

            public FilingOutcome file(in.sakshambharat.domain.complaint.Complaint c) { return filingOutcome; }

            public PortalStatus status(String reference) {
                if (portalFailure != null) throw portalFailure;
                return portalStatus;
            }

            public void followUp(String reference, String message) { followUps.add(message); }
        };

        public final List<String> pushed = java.util.Collections.synchronizedList(new ArrayList<>());
        public final NotificationSender sender = (device, n) -> {
            if (device.token().startsWith("dead")) throw new IllegalStateException("endpoint disabled");
            pushed.add(device.token() + ":" + n.key());
        };

        public Optional<BillingProvider.SubscriptionEvent> billingEvent = Optional.empty();
        /** Empty: approve at once (the mock); present: the provider wants the citizen to pay there. */
        public Optional<java.net.URI> paymentUrl = Optional.empty();
        public final List<String> checkouts = java.util.Collections.synchronizedList(new ArrayList<>());
        public final BillingProvider billing = new BillingProvider() {
            public String name() { return "billing-mock"; }

            public Checkout checkout(UserId user, Entitlement plan, long priceInr, String reference) {
                checkouts.add(plan.wire() + ":" + priceInr);
                return paymentUrl.<Checkout>map(Checkout.Pending::new).orElseGet(() -> new Checkout.Approved("pay-1"));
            }

            public Optional<SubscriptionEvent> parseWebhook(String body, String signature) {
                if (!"good".equals(signature)) throw DomainException.unauthenticated("Bad signature");
                return billingEvent;
            }
        };
    }
}
