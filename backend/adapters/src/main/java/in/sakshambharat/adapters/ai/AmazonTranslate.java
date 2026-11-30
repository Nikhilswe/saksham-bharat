package in.sakshambharat.adapters.ai;

import in.sakshambharat.domain.port.TranslationProvider;
import in.sakshambharat.domain.shared.LanguageCode;
import in.sakshambharat.platform.resilience.Resilience;
import software.amazon.awssdk.services.translate.TranslateClient;

/** Amazon Translate in ap-south-1 (ADR 0026): citizen speech into English, no third-party key. */
public final class AmazonTranslate implements TranslationProvider {
    private static final String NAME = "amazon-translate";

    private final TranslateClient translate;
    private final Resilience resilience;

    public AmazonTranslate(TranslateClient translate, Resilience resilience) {
        this.translate = translate;
        this.resilience = resilience;
    }

    @Override
    public String name() {
        return NAME;
    }

    @Override
    public String toEnglish(String text, LanguageCode from) {
        return resilience.call(NAME, () -> translate.translateText(b -> b.text(text).sourceLanguageCode(from.wire())
                .targetLanguageCode("en")).translatedText());
    }
}
