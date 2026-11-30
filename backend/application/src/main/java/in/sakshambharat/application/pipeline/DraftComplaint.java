package in.sakshambharat.application.pipeline;

import in.sakshambharat.application.complaint.ComplaintStore;
import in.sakshambharat.application.pipeline.SpeechStage.Clip;
import in.sakshambharat.application.pipeline.SpeechStage.Source;
import in.sakshambharat.application.shared.Auditor;
import in.sakshambharat.application.shared.Metrics;
import in.sakshambharat.application.shared.Settings;
import in.sakshambharat.domain.complaint.Actor;
import in.sakshambharat.domain.complaint.Complaint;
import in.sakshambharat.domain.complaint.ComplaintStatus;
import in.sakshambharat.domain.complaint.Draft;
import in.sakshambharat.domain.complaint.DraftFields;
import in.sakshambharat.domain.error.DomainException;
import in.sakshambharat.domain.event.DomainEvent;
import in.sakshambharat.domain.media.MediaKind;
import in.sakshambharat.domain.media.MediaUpload;
import in.sakshambharat.domain.port.DepartmentRepository;
import in.sakshambharat.domain.port.LlmProvider;
import in.sakshambharat.domain.port.LlmProvider.Sighting;
import in.sakshambharat.domain.port.MediaProcessor;
import in.sakshambharat.domain.port.MediaRepository;
import in.sakshambharat.domain.port.MediaStorage;
import in.sakshambharat.domain.shared.Ids.ComplaintId;
import in.sakshambharat.domain.shared.Ids.MediaId;
import jakarta.inject.Inject;
import jakarta.inject.Named;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ExecutorService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * The drafting pipeline (ADR 0016, 0024, 0026). Each kind of input goes to a model built for it,
 * and the LLM only writes, from a short text document:
 * <ol>
 *   <li>media is downloaded, videos decoded into soundtrack + keyframes, recordings converted to
 *       16 kHz WAV, all concurrently;
 *   <li>every image is moderated; unsafe media rejects the complaint;
 *   <li>speech-to-text and image identification run in parallel;
 *   <li>the LLM drafts from transcript + sightings + place; the draft is validated, grounded
 *       (hallucination check) and routed (rules first).
 * </ol>
 * Idempotent: a complaint that is no longer DRAFTING is skipped, so queue redelivery is safe.
 */
public final class DraftComplaint {
    private static final Logger log = LoggerFactory.getLogger(DraftComplaint.class);
    static final String UNSAFE_MEDIA = "This photo or video can't be accepted. Please record the problem again.";
    static final String NOTHING_FOUND = "We couldn't hear or see the problem. Please record again.";

    /** The pipeline's result, for logs and tests. */
    public enum Outcome { DRAFTED, REJECTED, SKIPPED }

    private final ComplaintStore store;
    private final MediaRepository mediaRepository;
    private final MediaStorage storage;
    private final MediaProcessor processor;
    private final SpeechStage speech;
    private final VisionStage vision;
    private final LlmProvider llm;
    private final DepartmentRepository departments;
    private final Auditor auditor;
    private final Settings.Ai settings;
    private final AiCalls ai;
    private final ExecutorService io;
    private final Metrics metrics;
    private final Clock clock;

    @Inject
    public DraftComplaint(ComplaintStore store, MediaRepository mediaRepository, MediaStorage storage,
            MediaProcessor processor, SpeechStage speech, VisionStage vision, LlmProvider llm,
            DepartmentRepository departments, Auditor auditor, Settings.Ai settings, AiCalls ai,
            @Named("io") ExecutorService io, Metrics metrics, Clock clock) {
        this.store = store;
        this.mediaRepository = mediaRepository;
        this.storage = storage;
        this.processor = processor;
        this.speech = speech;
        this.vision = vision;
        this.llm = llm;
        this.departments = departments;
        this.auditor = auditor;
        this.settings = settings;
        this.ai = ai;
        this.io = io;
        this.metrics = metrics;
        this.clock = clock;
    }

    public Outcome execute(ComplaintId id, Optional<MediaId> extraAudio, String correlationId) {
        var outcome = draft(id, extraAudio, correlationId);
        metrics.count("saksham.pipeline.outcome", "outcome", outcome.name().toLowerCase(Locale.ROOT));
        return outcome;
    }

    private Outcome draft(ComplaintId id, Optional<MediaId> extraAudio, String correlationId) {
        var complaint = store.get(id);
        if (complaint.status() != ComplaintStatus.DRAFTING) {
            log.info("complaint {} is {}, nothing to draft", id, complaint.status());
            return Outcome.SKIPPED;
        }
        var prepared = prepare(loadMedia(complaint, extraAudio));

        var unsafe = vision.unsafeContent(id, prepared.images());
        if (unsafe.isPresent()) {
            auditor.bySystem("media.blocked", "complaint", id, Map.of("labels", unsafe.get()), correlationId);
            return reject(complaint, UNSAFE_MEDIA, correlationId);
        }

        // Listening and looking are independent: run them in parallel.
        var heard = Async.supply(io, () -> speech.transcribe(id, prepared.clips(), complaint.draft()));
        var seen = Async.supply(io, () -> vision.identify(id, prepared.images()));
        var transcript = Async.join(heard);
        var sightings = Async.join(seen);

        var english = transcript.map(Draft.Transcript::english).orElse("");
        if (english.isBlank() && sightings.isEmpty()) return reject(complaint, NOTHING_FOUND, correlationId);

        var suggestion = suggestDraft(id, english, sightings, complaint);
        requireValid(suggestion); // before routing, so a bad draft never costs another LLM call
        recordVisionAgreement(suggestion, sightings);
        var department = route(id, suggestion, complaint);
        var confidence = groundedConfidence(suggestion, english, sightings);
        var fields = new DraftFields(suggestion.title(), suggestion.description(), suggestion.category(), department,
                complaint.capturedAt(), suggestion.priority());
        var provenance = new Draft.Provenance(llm.name(), suggestion.modelId(), settings.promptVersion(), confidence);
        var now = clock.instant();
        var draft = complaint.draft()
                .map(previous -> previous.regenerated(fields, transcript.orElse(null), provenance, now))
                .orElseGet(() -> Draft.generated(fields, transcript.orElse(null), provenance, now));

        store.change(complaint,
                c -> c.withDraft(draft, now).transition(ComplaintStatus.DRAFT_READY, Actor.SAKSHAM, Optional.empty(), now),
                List.of(new DomainEvent.StatusChanged(id, complaint.owner(), ComplaintStatus.DRAFT_READY)));
        auditor.bySystem("draft.generated", "complaint", id,
                Map.of("draftVersion", draft.version(), "confidence", confidence, "department", department), correlationId);
        // SLO: draft ready < 60 s p95 after the citizen's media arrived (backend brief §6).
        metrics.time("saksham.pipeline.draft_ready_latency", Duration.between(draftingSince(complaint), now),
                "kind", draft.version() == 1 ? "first" : "redraft");
        return Outcome.DRAFTED;
    }

    /** When the complaint last entered DRAFTING (creation, or "add details by voice"). */
    private static Instant draftingSince(Complaint complaint) {
        return complaint.timeline().reversed().stream().filter(e -> e.status() == ComplaintStatus.DRAFTING)
                .map(e -> e.at()).findFirst().orElse(complaint.createdAt());
    }

    // ---- media ---------------------------------------------------------------------------------

    private record Loaded(MediaUpload upload, byte[] bytes) {}

    /** What the AI stages work on: recordings as 16 kHz WAV, and every photo and video frame. */
    private record Prepared(List<Clip> clips, List<byte[]> images) {}

    private List<Loaded> loadMedia(Complaint complaint, Optional<MediaId> extraAudio) {
        var ids = new ArrayList<>(complaint.mediaIds());
        extraAudio.ifPresent(ids::add);
        // Downloads are I/O-bound: fetch every file concurrently.
        return Async.all(io, ids, mid -> {
            var upload = mediaRepository.findById(mid).orElseThrow(() -> DomainException.notFound("Media " + mid));
            return new Loaded(upload, storage.read(upload.objectKey()));
        });
    }

    /** Decodes videos and converts recordings concurrently; photos are used as they are. */
    private Prepared prepare(List<Loaded> media) {
        var converted = Async.all(io, media, m -> switch (m.upload().kind()) {
            case VIDEO -> {
                var extracted = processor.extract(m.bytes(), m.upload().mimeType(), settings.keyframes());
                var clips = extracted.audio().length == 0 ? List.<Clip>of() : List.of(new Clip(extracted.audio(), Source.VIDEO));
                yield new Prepared(clips, extracted.keyframes());
            }
            case AUDIO -> new Prepared(
                    List.of(new Clip(processor.toSpeechAudio(m.bytes(), m.upload().mimeType()), Source.VOICE)), List.of());
            case IMAGE -> new Prepared(List.of(), List.of(m.bytes()));
        });
        var clips = new ArrayList<Clip>();
        var images = new ArrayList<byte[]>();
        converted.forEach(p -> {
            clips.addAll(p.clips());
            images.addAll(p.images());
        });
        return new Prepared(clips, images);
    }

    // ---- drafting and routing ------------------------------------------------------------------

    private LlmProvider.DraftSuggestion suggestDraft(ComplaintId id, String english, List<Sighting> sightings,
            Complaint complaint) {
        var place = complaint.capturedAt();
        var input = new LlmProvider.DraftInput(english, sightings, place.ward(), place.city(), settings.promptVersion());
        var document = english + "\n" + sightings;
        return ai.run(new AiCalls.Call(id, "draft", llm.name(), Optional.of(settings.promptVersion()),
                        Hashing.sha256(document)),
                () -> llm.draft(input), s -> s.category().wire() + "/" + s.priority().wire(),
                LlmProvider.DraftSuggestion::modelId);
    }

    /** How often the LLM's category matches what the vision model saw most confidently. */
    private void recordVisionAgreement(LlmProvider.DraftSuggestion suggestion, List<Sighting> sightings) {
        if (sightings.isEmpty()) return;
        var agrees = sightings.getFirst().category() == suggestion.category();
        metrics.count("saksham.ai.vision_agreement", "agrees", String.valueOf(agrees), "provider", llm.name());
    }

    /** Rules first; the LLM only breaks ties, and only with a department that exists (ADR 0018). */
    private String route(ComplaintId id, LlmProvider.DraftSuggestion suggestion, Complaint complaint) {
        var city = complaint.capturedAt().city().map(c -> c.toLowerCase(Locale.ROOT));
        var byRule = city.flatMap(c -> departments.route(c, suggestion.category()));
        if (byRule.isPresent()) {
            metrics.count("saksham.ai.routing", "source", "rule");
            return byRule.get().id();
        }

        var candidates = departments.findAll().stream().map(DepartmentRepository.Department::id).toList();
        if (candidates.isEmpty()) throw new IllegalStateException("No departments configured");
        var chosen = ai.run(new AiCalls.Call(id, "route", llm.name(), Optional.of(settings.promptVersion()),
                        Hashing.sha256(suggestion.category().wire() + city.orElse(""))),
                () -> llm.chooseDepartment(suggestion, candidates, settings.promptVersion()), dept -> dept,
                dept -> suggestion.modelId());
        if (!candidates.contains(chosen)) {
            metrics.count("saksham.ai.output_rejected", "stage", "route", "reason", "unknown_department");
            throw new IllegalStateException("LLM chose an unknown department: " + chosen);
        }
        metrics.count("saksham.ai.routing", "source", "llm");
        return chosen;
    }

    /**
     * Applies the hallucination check and records the AI-quality metrics: ungrounded numbers per
     * draft, the share of drafts flagged, the confidence distribution and low-confidence drafts.
     * A number is grounded when the citizen said it or a sighting mentions it.
     */
    private double groundedConfidence(LlmProvider.DraftSuggestion s, String transcript, List<Sighting> sightings) {
        var evidence = transcript + " " + String.join(" ", sightings.stream().map(Sighting::label).toList());
        var ungrounded = Grounding.ungroundedNumbers(s.title() + " " + s.description(), evidence);
        metrics.observe("saksham.ai.hallucination.ungrounded_numbers", ungrounded.size(), "provider", llm.name());
        var confidence = s.confidence();
        if (!ungrounded.isEmpty()) {
            metrics.count("saksham.ai.hallucination.flagged", "provider", llm.name(), "kind", "ungrounded_number");
            // Below the threshold, so the app highlights the draft for checking.
            confidence = Math.min(confidence, Math.max(0, settings.lowConfidenceThreshold() - 0.01));
        }
        metrics.observe("saksham.ai.draft.confidence", confidence, "provider", llm.name());
        if (confidence < settings.lowConfidenceThreshold()) metrics.count("saksham.ai.draft.low_confidence", "provider", llm.name());
        return confidence;
    }

    /** Structured output that breaks our rules is a provider failure: retry, never store it. */
    private void requireValid(LlmProvider.DraftSuggestion s) {
        try {
            DraftFields.validateText(s.title(), s.description());
        } catch (IllegalArgumentException e) {
            metrics.count("saksham.ai.output_rejected", "stage", "draft", "reason", "validation");
            throw new IllegalStateException("LLM draft failed validation: " + e.getMessage(), e);
        }
    }

    private Outcome reject(Complaint complaint, String reason, String correlationId) {
        var now = clock.instant();
        store.change(complaint, c -> c.transition(ComplaintStatus.REJECTED, Actor.SAKSHAM, Optional.of(reason), now),
                List.of(new DomainEvent.StatusChanged(complaint.id(), complaint.owner(), ComplaintStatus.REJECTED)));
        auditor.bySystem("complaint.rejected", "complaint", complaint.id(), Map.of("reason", reason), correlationId);
        return Outcome.REJECTED;
    }
}
