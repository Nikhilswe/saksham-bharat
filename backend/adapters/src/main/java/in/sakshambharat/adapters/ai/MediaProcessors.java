package in.sakshambharat.adapters.ai;

import in.sakshambharat.domain.port.MediaProcessor;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.concurrent.TimeUnit;

/** Video decoding for the pipeline (ADR 0024). */
public final class MediaProcessors {
    private MediaProcessors() {}

    /**
     * Uses the ffmpeg binary (installed in the worker image): extracts a 16 kHz mono WAV soundtrack
     * for speech-to-text and up to {@code n} JPEG keyframes, one every few seconds, for vision.
     */
    public static final class Ffmpeg implements MediaProcessor {
        private final Duration timeout;

        public Ffmpeg(Duration timeout) {
            this.timeout = timeout;
        }

        @Override
        public Extracted extract(byte[] video, String mimeType, int keyframeCount) {
            Path dir = null;
            try {
                dir = Files.createTempDirectory("saksham-media");
                var input = Files.write(dir.resolve("input"), video);
                var audio = dir.resolve("audio.wav");
                run(List.of("ffmpeg", "-nostdin", "-loglevel", "error", "-i", input.toString(), "-vn", "-ac", "1",
                        "-ar", "16000", "-f", "wav", audio.toString()), true);
                run(List.of("ffmpeg", "-nostdin", "-loglevel", "error", "-i", input.toString(), "-vf",
                        "fps=1/3,scale=640:-2", "-frames:v", String.valueOf(keyframeCount),
                        dir.resolve("frame-%02d.jpg").toString()), false);
                var frames = new ArrayList<byte[]>();
                try (var files = Files.list(dir)) {
                    for (var f : files.filter(p -> p.getFileName().toString().startsWith("frame-")).sorted().toList()) {
                        frames.add(Files.readAllBytes(f));
                    }
                }
                // A silent video has no audio stream: return empty audio, not an error.
                var audioBytes = Files.exists(audio) ? Files.readAllBytes(audio) : new byte[0];
                return new Extracted(audioBytes, frames);
            } catch (IOException e) {
                throw new IllegalStateException("Cannot decode video", e);
            } finally {
                deleteQuietly(dir);
            }
        }

        @Override
        public byte[] toSpeechAudio(byte[] audio, String mimeType) {
            Path dir = null;
            try {
                dir = Files.createTempDirectory("saksham-audio");
                var input = Files.write(dir.resolve("input"), audio);
                var wav = dir.resolve("speech.wav");
                run(List.of("ffmpeg", "-nostdin", "-loglevel", "error", "-i", input.toString(), "-vn", "-ac", "1",
                        "-ar", "16000", "-f", "wav", wav.toString()), false);
                return Files.readAllBytes(wav);
            } catch (IOException e) {
                throw new IllegalStateException("Cannot convert recording", e);
            } finally {
                deleteQuietly(dir);
            }
        }

        private void run(List<String> command, boolean allowFailure) throws IOException {
            var process = new ProcessBuilder(command).redirectErrorStream(true).start();
            try {
                var output = new String(process.getInputStream().readAllBytes());
                if (!process.waitFor(timeout.toMillis(), TimeUnit.MILLISECONDS)) {
                    process.destroyForcibly();
                    throw new IllegalStateException("ffmpeg timed out");
                }
                if (process.exitValue() != 0 && !allowFailure) {
                    throw new IllegalStateException("ffmpeg failed: " + output.strip());
                }
            } catch (InterruptedException e) {
                process.destroyForcibly();
                Thread.currentThread().interrupt();
                throw new IllegalStateException("ffmpeg interrupted", e);
            }
        }

        private static void deleteQuietly(Path dir) {
            if (dir == null) return;
            try (var walk = Files.walk(dir)) {
                walk.sorted(Comparator.reverseOrder()).forEach(p -> p.toFile().delete());
            } catch (IOException ignored) {
                // temp files are best-effort cleanup
            }
        }
    }

    /**
     * For tests without ffmpeg: treats the whole video as its soundtrack, yields no keyframes, and
     * passes recordings through unchanged (the mock speech provider ignores the format).
     */
    public static final class Passthrough implements MediaProcessor {
        @Override
        public Extracted extract(byte[] video, String mimeType, int keyframeCount) {
            return new Extracted(video, List.of());
        }

        @Override
        public byte[] toSpeechAudio(byte[] audio, String mimeType) {
            return audio;
        }
    }
}
