/** Formatting helpers over `Intl` (Hermes Intl), keyed by the UI language. */

/** `m:ss` for recording timers. */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

export type RelativeUnit = 'justNow' | 'minutesAgo' | 'hoursAgo' | 'daysAgo';

/** Coarse "time ago" bucket; the caller localises it with `t('time.<unit>', { count })`. */
export function relativeTime(
  iso: string,
  now: Date,
): { unit: RelativeUnit; count: number } {
  const diff = Math.max(0, now.getTime() - Date.parse(iso));
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return { unit: 'justNow', count: 0 };
  if (minutes < 60) return { unit: 'minutesAgo', count: minutes };
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return { unit: 'hoursAgo', count: hours };
  return { unit: 'daysAgo', count: Math.floor(hours / 24) };
}

function locale(language: string): string {
  return language === 'hi' ? 'hi-IN' : 'en-IN';
}

export function formatDate(iso: string, language: string): string {
  return new Intl.DateTimeFormat(locale(language), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(iso));
}

export function formatDateTime(iso: string, language: string): string {
  return new Intl.DateTimeFormat(locale(language), {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(iso));
}

/** Whole rupees, Indian grouping: ₹1,999. */
export function formatInr(rupees: number, language: string): string {
  return new Intl.NumberFormat(locale(language), {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(rupees);
}

/** Seconds until `iso`, never negative (OTP resend countdown). */
export function secondsUntil(iso: string, now: Date): number {
  return Math.max(0, Math.ceil((Date.parse(iso) - now.getTime()) / 1000));
}
