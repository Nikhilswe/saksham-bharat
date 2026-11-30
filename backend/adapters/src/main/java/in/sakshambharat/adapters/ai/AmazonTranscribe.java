package in.sakshambharat.adapters.ai;

import com.fasterxml.jackson.databind.ObjectMapper;
import in.sakshambharat.domain.port.SpeechProvider;
import in.sakshambharat.domain.shared.LanguageCode;
import in.sakshambharat.platform.resilience.Resilience;
import java.io.IOException;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.OptionalDouble;
import java.util.UUID;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.transcribe.TranscribeClient;
import software.amazon.awssdk.services.transcribe.model.TranscriptionJobStatus;

/**
 * Amazon Transcribe in ap-south-1 (ADR 0026): no third-party key. Transcribe works on files, so
 * each clip is put in the media bucket under a temporary key, transcribed as a batch job, and the
 * audio and transcript are deleted afterwards. Without a language hint, Transcribe identifies the
 * language among the Indian languages it supports.
 */
public final class AmazonTranscribe implements SpeechProvider {
    private static final String NAME = "transcribe";
    /** Saksham language → Transcribe language code (the Indian languages Transcribe supports). */
    private static final Map<LanguageCode, String> CODES = Map.of(
            LanguageCode.EN, "en-IN", LanguageCode.HI, "hi-IN", LanguageCode.TA, "ta-IN", LanguageCode.TE, "te-IN",
            LanguageCode.BN, "bn-IN", LanguageCode.MR, "mr-IN", LanguageCode.KN, "kn-IN", LanguageCode.ML, "ml-IN",
            LanguageCode.GU, "gu-IN", LanguageCode.PA, "pa-IN");
    /** Candidates for language identification, most likely first. */
    private static final List<String> IDENTIFY = List.of("hi-IN", "en-IN", "ta-IN", "te-IN", "bn-IN", "mr-IN",
            "kn-IN", "ml-IN", "gu-IN", "pa-IN");

    private final TranscribeClient transcribe;
    private final S3Client s3;
    private final String bucket;
    private final ObjectMapper json;
    private final Duration timeout;
    private final Resilience resilience;

    public AmazonTranscribe(TranscribeClient transcribe, S3Client s3, String bucket, ObjectMapper json,
            Duration timeout, Resilience resilience) {
        this.transcribe = transcribe;
        this.s3 = s3;
        this.bucket = bucket;
        this.json = json;
        this.timeout = timeout;
        this.resilience = resilience;
    }

    @Override
    public String name() {
        return NAME;
    }

    @Override
    public Transcription transcribe(byte[] wav16kMono, Optional<LanguageCode> hint) {
        var job = "saksham-" + UUID.randomUUID();
        var audioKey = "transcribe/" + job + ".wav";
        var resultKey = "transcribe/" + job + ".json";
        s3.putObject(b -> b.bucket(bucket).key(audioKey).contentType("audio/wav"), RequestBody.fromBytes(wav16kMono));
        try {
            var language = hint.map(CODES::get);
            resilience.call(NAME, () -> transcribe.startTranscriptionJob(b -> {
                b.transcriptionJobName(job).media(m -> m.mediaFileUri("s3://" + bucket + "/" + audioKey))
                        .mediaFormat("wav").mediaSampleRateHertz(16_000)
                        .outputBucketName(bucket).outputKey(resultKey);
                if (language.isPresent()) b.languageCode(language.get());
                else b.identifyLanguage(true).languageOptionsWithStrings(IDENTIFY);
            }));
            var detected = awaitCompletion(job);
            var text = readTranscript(resultKey);
            var code = CODES.entrySet().stream().filter(e -> e.getValue().equals(detected)).map(Map.Entry::getKey)
                    .findFirst().or(() -> hint).orElse(LanguageCode.HI);
            return new Transcription(code, text, OptionalDouble.empty(), NAME);
        } finally {
            s3.deleteObject(b -> b.bucket(bucket).key(audioKey));
            s3.deleteObject(b -> b.bucket(bucket).key(resultKey));
        }
    }

    /** Polls until the job finishes; returns the language Transcribe used. */
    private String awaitCompletion(String job) {
        var deadline = System.nanoTime() + timeout.toNanos();
        while (System.nanoTime() < deadline) {
            var status = transcribe.getTranscriptionJob(b -> b.transcriptionJobName(job)).transcriptionJob();
            if (status.transcriptionJobStatus() == TranscriptionJobStatus.COMPLETED) return status.languageCodeAsString();
            if (status.transcriptionJobStatus() == TranscriptionJobStatus.FAILED) {
                throw new IllegalStateException("Transcribe job failed: " + status.failureReason());
            }
            try {
                Thread.sleep(1_000); // a virtual thread: waiting costs no platform thread
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new IllegalStateException("Interrupted while transcribing", e);
            }
        }
        throw new IllegalStateException("Transcribe job timed out after " + timeout);
    }

    private String readTranscript(String key) {
        try {
            var body = s3.getObjectAsBytes(b -> b.bucket(bucket).key(key)).asByteArray();
            return json.readTree(body).path("results").path("transcripts").path(0).path("transcript").asText("");
        } catch (IOException e) {
            throw new IllegalStateException("Unreadable Transcribe result", e);
        }
    }
}
