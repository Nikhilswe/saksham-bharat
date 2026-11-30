import { LANGUAGE_CODES, type LanguageCode } from '@saksham/contracts';

/**
 * Supported-language registry (ADR 0007). Adding a language is data: translate the
 * bundles, add the script's font, then flip `enabled`.
 */
export type LanguageScript =
  | 'latin'
  | 'devanagari'
  | 'bengali'
  | 'gujarati'
  | 'gurmukhi'
  | 'kannada'
  | 'malayalam'
  | 'odia'
  | 'tamil'
  | 'telugu'
  | 'perso-arabic'
  | 'meetei'
  | 'ol-chiki';

export interface LanguageInfo {
  code: LanguageCode;
  /** Name in the language itself, shown in pickers. */
  nativeName: string;
  englishName: string;
  script: LanguageScript;
  direction: 'ltr' | 'rtl';
  /** True once the UI is fully translated and its font is bundled. */
  enabled: boolean;
}

export const LANGUAGES: readonly LanguageInfo[] = [
  {
    code: 'en',
    nativeName: 'English',
    englishName: 'English',
    script: 'latin',
    direction: 'ltr',
    enabled: true,
  },
  {
    code: 'hi',
    nativeName: 'हिन्दी',
    englishName: 'Hindi',
    script: 'devanagari',
    direction: 'ltr',
    enabled: true,
  },
  {
    code: 'as',
    nativeName: 'অসমীয়া',
    englishName: 'Assamese',
    script: 'bengali',
    direction: 'ltr',
    enabled: false,
  },
  {
    code: 'bn',
    nativeName: 'বাংলা',
    englishName: 'Bengali',
    script: 'bengali',
    direction: 'ltr',
    enabled: false,
  },
  {
    code: 'brx',
    nativeName: 'बड़ो',
    englishName: 'Bodo',
    script: 'devanagari',
    direction: 'ltr',
    enabled: false,
  },
  {
    code: 'doi',
    nativeName: 'डोगरी',
    englishName: 'Dogri',
    script: 'devanagari',
    direction: 'ltr',
    enabled: false,
  },
  {
    code: 'gu',
    nativeName: 'ગુજરાતી',
    englishName: 'Gujarati',
    script: 'gujarati',
    direction: 'ltr',
    enabled: false,
  },
  {
    code: 'kn',
    nativeName: 'ಕನ್ನಡ',
    englishName: 'Kannada',
    script: 'kannada',
    direction: 'ltr',
    enabled: false,
  },
  {
    code: 'ks',
    nativeName: 'کٲشُر',
    englishName: 'Kashmiri',
    script: 'perso-arabic',
    direction: 'rtl',
    enabled: false,
  },
  {
    code: 'kok',
    nativeName: 'कोंकणी',
    englishName: 'Konkani',
    script: 'devanagari',
    direction: 'ltr',
    enabled: false,
  },
  {
    code: 'mai',
    nativeName: 'मैथिली',
    englishName: 'Maithili',
    script: 'devanagari',
    direction: 'ltr',
    enabled: false,
  },
  {
    code: 'ml',
    nativeName: 'മലയാളം',
    englishName: 'Malayalam',
    script: 'malayalam',
    direction: 'ltr',
    enabled: false,
  },
  {
    code: 'mni',
    nativeName: 'ꯃꯩꯇꯩꯂꯣꯟ',
    englishName: 'Manipuri',
    script: 'meetei',
    direction: 'ltr',
    enabled: false,
  },
  {
    code: 'mr',
    nativeName: 'मराठी',
    englishName: 'Marathi',
    script: 'devanagari',
    direction: 'ltr',
    enabled: false,
  },
  {
    code: 'ne',
    nativeName: 'नेपाली',
    englishName: 'Nepali',
    script: 'devanagari',
    direction: 'ltr',
    enabled: false,
  },
  {
    code: 'or',
    nativeName: 'ଓଡ଼ିଆ',
    englishName: 'Odia',
    script: 'odia',
    direction: 'ltr',
    enabled: false,
  },
  {
    code: 'pa',
    nativeName: 'ਪੰਜਾਬੀ',
    englishName: 'Punjabi',
    script: 'gurmukhi',
    direction: 'ltr',
    enabled: false,
  },
  {
    code: 'sa',
    nativeName: 'संस्कृतम्',
    englishName: 'Sanskrit',
    script: 'devanagari',
    direction: 'ltr',
    enabled: false,
  },
  {
    code: 'sat',
    nativeName: 'ᱥᱟᱱᱛᱟᱲᱤ',
    englishName: 'Santali',
    script: 'ol-chiki',
    direction: 'ltr',
    enabled: false,
  },
  {
    code: 'sd',
    nativeName: 'سنڌي',
    englishName: 'Sindhi',
    script: 'perso-arabic',
    direction: 'rtl',
    enabled: false,
  },
  {
    code: 'ta',
    nativeName: 'தமிழ்',
    englishName: 'Tamil',
    script: 'tamil',
    direction: 'ltr',
    enabled: false,
  },
  {
    code: 'te',
    nativeName: 'తెలుగు',
    englishName: 'Telugu',
    script: 'telugu',
    direction: 'ltr',
    enabled: false,
  },
  {
    code: 'ur',
    nativeName: 'اردو',
    englishName: 'Urdu',
    script: 'perso-arabic',
    direction: 'rtl',
    enabled: false,
  },
];

export const ENABLED_LANGUAGES = LANGUAGES.filter(l => l.enabled);
export type UiLanguage = 'en' | 'hi';
export const FALLBACK_LANGUAGE: UiLanguage = 'en';

export function languageInfo(code: LanguageCode): LanguageInfo {
  const info = LANGUAGES.find(l => l.code === code);
  if (!info) throw new Error(`Unknown language ${code}`);
  return info;
}

export function isUiLanguage(code: string | null | undefined): code is UiLanguage {
  return ENABLED_LANGUAGES.some(l => l.code === code);
}

/** First enabled language among the device's preferences, else English. */
export function pickUiLanguage(preferred: readonly string[]): UiLanguage {
  for (const tag of preferred) {
    const base = tag.toLowerCase().split(/[-_]/)[0];
    if (isUiLanguage(base)) return base;
  }
  return FALLBACK_LANGUAGE;
}

/** Every contract language has a registry row (checked by a test). */
export const REGISTRY_CODES: readonly LanguageCode[] = LANGUAGE_CODES;
