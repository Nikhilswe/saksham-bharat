package in.sakshambharat.domain.port;

import in.sakshambharat.domain.shared.LanguageCode;

/** Translates citizen speech into English for drafting. */
public interface TranslationProvider {
    String name();

    String toEnglish(String text, LanguageCode from);
}
