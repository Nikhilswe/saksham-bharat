package in.sakshambharat.application.pipeline;

import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * Hallucination check (ADR 0018): numbers in the draft (house numbers, durations, counts) must
 * appear in what the citizen actually said. Ungrounded numbers lower the draft's confidence,
 * so the app asks the citizen to check it.
 */
final class Grounding {
    private static final Pattern NUMBER = Pattern.compile("\\d+");

    private Grounding() {}

    static Set<String> ungroundedNumbers(String draftText, String sourceText) {
        var source = numbers(sourceText);
        return numbers(draftText).stream().filter(n -> !source.contains(n)).collect(Collectors.toSet());
    }

    private static Set<String> numbers(String text) {
        return NUMBER.matcher(text).results().map(m -> m.group()).collect(Collectors.toSet());
    }
}
