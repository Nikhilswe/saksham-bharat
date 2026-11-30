import { ENABLED_LANGUAGES, type UiLanguage } from '@lib/i18n';

export type Greeting = 'morning' | 'afternoon' | 'evening';

/** Greeting for the local hour: morning before 12, afternoon before 17. */
export function greetingFor(date: Date): Greeting {
  const hour = date.getHours();
  if (hour < 12) return 'morning';
  if (hour < 17) return 'afternoon';
  return 'evening';
}

/** The language pill cycles through the enabled UI languages. */
export function nextLanguage(current: UiLanguage): UiLanguage {
  const codes = ENABLED_LANGUAGES.map(l => l.code as UiLanguage);
  const i = codes.indexOf(current);
  return codes[(i + 1) % codes.length] ?? 'en';
}

/** Home shows this many active reports; the rest are under Reports. */
export const HOME_REPORT_LIMIT = 3;

/** First name for the greeting, or null to use the generic word. */
export function firstName(name: string | null | undefined): string | null {
  const first = name?.trim().split(/\s+/)[0];
  return first && first.length > 0 ? first : null;
}
