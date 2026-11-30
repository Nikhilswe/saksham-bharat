package in.sakshambharat.domain.port;

import java.util.List;

/**
 * Prepares media for the AI stages: decodes a video into its soundtrack and a few keyframes, and
 * converts any recording to the one format every speech provider accepts (16 kHz mono WAV).
 */
public interface MediaProcessor {
    /** {@code audio}: 16 kHz mono WAV (empty when the video has no soundtrack). */
    record Extracted(byte[] audio, List<byte[]> keyframes) {}

    Extracted extract(byte[] video, String mimeType, int keyframeCount);

    /** Converts a voice recording (AAC, Opus, …) to 16 kHz mono WAV. */
    byte[] toSpeechAudio(byte[] audio, String mimeType);
}
