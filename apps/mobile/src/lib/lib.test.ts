import { ERROR_CODES, LANGUAGE_CODES } from '@saksham/contracts';
import { z } from 'zod';

import {
  AppError,
  CLIENT_ERROR_CODES,
  errorMessageKey,
  isRetryable,
  toAppError,
} from './errors';
import { formatDate, formatDuration, relativeTime, secondsUntil } from './format';
import { createI18n } from './i18n';
import {
  ENABLED_LANGUAGES,
  LANGUAGES,
  languageInfo,
  pickUiLanguage,
} from './i18n/registry';
import { en, hi, NAMESPACES } from './i18n/resources';
import { coarsen, createLogger, redact, REDACTED, type LogRecord } from './logger';
import { refreshEvery } from './queries';

describe('logger redaction', () => {
  it('masks phones and emails inside strings', () => {
    const out = redact({
      note: 'Call +91 98765 43210 or 9876543210, mail asha@example.in',
    }) as {
      note: string;
    };
    expect(out.note).not.toMatch(/98765|asha@/);
    expect(out.note).toContain(REDACTED);
  });

  it('redacts secret keys and coarsens precise GPS', () => {
    const out = redact({
      phone: '+919876543210',
      accessToken: 'abc',
      otp: '123456',
      place: { point: { lat: 28.631512, lng: 77.216734, accuracyM: 9 } },
      nested: [{ email: 'a@b.co' }],
      error: new Error('failed for 9876543210'),
    });
    expect(out).toEqual({
      phone: REDACTED,
      accessToken: REDACTED,
      otp: REDACTED,
      place: { point: { lat: 28.63, lng: 77.22, accuracyM: 9 } },
      nested: [{ email: REDACTED }],
      error: { name: 'Error', message: `failed for ${REDACTED}` },
    });
    expect(coarsen(12.3456)).toBe(12.35);
  });

  it('filters by level, merges child context and redacts before every sink', () => {
    const records: LogRecord[] = [];
    const log = createLogger({
      level: 'info',
      sinks: [r => records.push(r)],
      now: () => new Date(0),
    });
    log.debug('hidden');
    log.child({ screen: 'Otp' }).info('sent to 9876543210', { phone: '9876543210' });
    log.warn('w');
    log.error('e');
    expect(records.map(r => r.level)).toEqual(['info', 'warn', 'error']);
    expect(records[0]).toEqual({
      level: 'info',
      message: `sent to ${REDACTED}`,
      at: '1970-01-01T00:00:00.000Z',
      context: { screen: 'Otp', phone: REDACTED },
    });
  });
});

describe('errors', () => {
  it('normalises API bodies, zod errors, aborts and unknowns', () => {
    expect(
      toAppError({ code: 'CONFLICT', message: 'x', correlationId: 'c' }),
    ).toMatchObject({
      code: 'CONFLICT',
      correlationId: 'c',
    });
    const zod = z.object({ a: z.string() }).safeParse({});
    expect(toAppError(zod.error)).toMatchObject({
      code: 'VALIDATION_FAILED',
      fieldErrors: { a: expect.any(Array) },
    });
    const abort = new Error('aborted');
    abort.name = 'AbortError';
    expect(toAppError(abort).code).toBe('CANCELLED');
    expect(
      toAppError(Object.assign(new Error('x'), { code: 'ILLEGAL_TRANSITION' })).code,
    ).toBe('ILLEGAL_TRANSITION');
    expect(toAppError('boom').code).toBe('UNKNOWN');
    const same = new AppError('OFFLINE');
    expect(toAppError(same)).toBe(same);
  });

  it('knows which errors are worth retrying', () => {
    expect(isRetryable(new AppError('OFFLINE'))).toBe(true);
    expect(isRetryable(new AppError('VALIDATION_FAILED'))).toBe(false);
    expect(errorMessageKey(new AppError('RATE_LIMITED'))).toBe('errors:RATE_LIMITED');
  });

  it('has a localised message for every error code', () => {
    for (const code of [...ERROR_CODES, ...CLIENT_ERROR_CODES]) {
      expect(en.errors).toHaveProperty(code);
    }
  });
});

describe('format', () => {
  const now = new Date('2026-11-28T10:00:00.000Z');
  it('formats durations and relative times', () => {
    expect(formatDuration(65_400)).toBe('1:05');
    expect(formatDuration(-5)).toBe('0:00');
    expect(relativeTime('2026-11-28T09:59:40.000Z', now)).toEqual({
      unit: 'justNow',
      count: 0,
    });
    expect(relativeTime('2026-11-28T09:15:00.000Z', now)).toEqual({
      unit: 'minutesAgo',
      count: 45,
    });
    expect(relativeTime('2026-11-28T05:00:00.000Z', now)).toEqual({
      unit: 'hoursAgo',
      count: 5,
    });
    expect(relativeTime('2026-11-25T10:00:00.000Z', now)).toEqual({
      unit: 'daysAgo',
      count: 3,
    });
    expect(secondsUntil('2026-11-28T10:00:29.200Z', now)).toBe(30);
    expect(secondsUntil('2026-11-28T09:00:00.000Z', now)).toBe(0);
    expect(formatDate('2026-11-28T10:00:00.000Z', 'en')).toMatch(/2026/);
  });
});

/** Every leaf key path of a nested bundle, e.g. `actions.continue`. */
function keyPaths(value: unknown, prefix = ''): string[] {
  if (typeof value !== 'object' || value === null) return [prefix];
  return Object.entries(value).flatMap(([k, v]) =>
    keyPaths(v, prefix ? `${prefix}.${k}` : k),
  );
}

describe('i18n', () => {
  it.each(NAMESPACES)('Hindi has exactly the English keys in %s', ns => {
    expect(keyPaths(hi[ns]).sort()).toEqual(keyPaths(en[ns]).sort());
  });

  it('has no empty translations', () => {
    for (const ns of NAMESPACES) {
      for (const bundle of [en[ns], hi[ns]]) {
        const leaves = keyPaths(bundle).map(path =>
          path
            .split('.')
            .reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], bundle),
        );
        expect(leaves.every(v => typeof v === 'string' && v.trim().length > 0)).toBe(
          true,
        );
      }
    }
  });

  it('lists all 22 scheduled languages plus English, with en and hi enabled', () => {
    expect(LANGUAGES.map(l => l.code).sort()).toEqual([...LANGUAGE_CODES].sort());
    expect(ENABLED_LANGUAGES.map(l => l.code)).toEqual(['en', 'hi']);
    expect(languageInfo('ur').direction).toBe('rtl');
    expect(() => languageInfo('xx' as never)).toThrow();
  });

  it('picks the first enabled device language', () => {
    expect(pickUiLanguage(['ta-IN', 'hi-IN', 'en-GB'])).toBe('hi');
    expect(pickUiLanguage(['fr'])).toBe('en');
  });

  it('translates synchronously with plurals and Hindi', () => {
    const i18n = createI18n('hi');
    expect(i18n.t('actions.continue')).toBe('आगे बढ़ें');
    void i18n.changeLanguage('en');
    expect(i18n.t('time.daysAgo', { count: 2 })).toBe('2 days ago');
    expect(i18n.t('errors:OFFLINE')).toMatch(/offline/);
  });
});

describe('refreshEvery', () => {
  it('polls while the server is drafting or filing, and not once settled', () => {
    expect(refreshEvery('DRAFTING', true)).toBe(1500);
    expect(refreshEvery('DRAFTING', false)).toBe(false);
    expect(refreshEvery('SUBMITTED', false)).toBe(5000);
    expect(refreshEvery('FILED', true)).toBe(false);
    expect(refreshEvery(undefined, true)).toBe(false);
  });
});
