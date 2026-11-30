import i18next, { type i18n as I18n } from 'i18next';
import { initReactI18next } from 'react-i18next';
import { getLocales } from 'react-native-localize';

import { FALLBACK_LANGUAGE, pickUiLanguage, type UiLanguage } from './registry';
import { en, hi, NAMESPACES } from './resources';

export * from './registry';
export { NAMESPACES } from './resources';
export type { Namespace } from './resources';

/** The device's preferred UI language among the enabled ones. */
export function deviceLanguage(): UiLanguage {
  try {
    return pickUiLanguage(getLocales().map(l => l.languageTag));
  } catch {
    return FALLBACK_LANGUAGE;
  }
}

/**
 * Creates and synchronously initialises an i18next instance with every bundle
 * (they're small and bundled, so there is no async loading or flash of keys).
 */
export function createI18n(language: UiLanguage): I18n {
  const instance = i18next.createInstance();
  void instance.use(initReactI18next).init({
    resources: { en, hi } as Record<string, Record<string, object>>,
    lng: language,
    fallbackLng: FALLBACK_LANGUAGE,
    ns: NAMESPACES,
    defaultNS: 'common',
    initAsync: false,
    interpolation: { escapeValue: false },
    returnNull: false,
  });
  return instance;
}
