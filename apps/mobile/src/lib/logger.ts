/**
 * Structured logger with levels and PII redaction (brief §6). Phone numbers, email
 * addresses, tokens and OTP codes are masked; precise GPS is rounded to ~1 km.
 * Redaction runs on every record before it reaches any sink.
 */
export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVELS: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };

export interface LogRecord {
  level: LogLevel;
  message: string;
  at: string;
  context?: Record<string, unknown>;
}

export type LogSink = (record: LogRecord) => void;

export const REDACTED = '[redacted]';

/** Keys whose values are secret or personal, whatever they contain. */
const SECRET_KEYS =
  /^(phone|mobile|email|otp|otpcode|accesstoken|refreshtoken|token|session|password|name|address|transcript|original|english|description)$/i;
const LAT_KEYS = /^(lat|latitude)$/i;
const LNG_KEYS = /^(lng|lon|long|longitude)$/i;

// +91 98765 43210, 098765-43210, 9876543210: Indian mobiles in any common format.
const PHONE = /(?:\+?91[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5}\b/g;
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

/** Two decimals ≈ 1.1 km: enough to debug a ward lookup, not to find a home. */
export function coarsen(coordinate: number): number {
  return Math.round(coordinate * 100) / 100;
}

export function redactString(value: string): string {
  return value.replace(EMAIL, REDACTED).replace(PHONE, REDACTED);
}

export function redact(value: unknown, key = '', depth = 0): unknown {
  if (depth > 8) return REDACTED;
  if (value === null || value === undefined) return value;
  if ((LAT_KEYS.test(key) || LNG_KEYS.test(key)) && typeof value === 'number')
    return coarsen(value);
  if (SECRET_KEYS.test(key)) return REDACTED;
  if (typeof value === 'string') return redactString(value);
  if (Array.isArray(value)) return value.map(v => redact(v, '', depth + 1));
  if (value instanceof Error) {
    return { name: value.name, message: redactString(value.message) };
  }
  if (typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, redact(v, k, depth + 1)]),
    );
  }
  return value;
}

export interface Logger {
  debug(message: string, context?: Record<string, unknown>): void;
  info(message: string, context?: Record<string, unknown>): void;
  warn(message: string, context?: Record<string, unknown>): void;
  error(message: string, context?: Record<string, unknown>): void;
  child(context: Record<string, unknown>): Logger;
}

export const consoleSink: LogSink = record => {
  const line = `[${record.level}] ${record.message}`;
  const fn =
    record.level === 'error'
      ? console.error
      : record.level === 'warn'
        ? console.warn
        : console.log;
  if (record.context) fn(line, record.context);
  else fn(line);
};

export function createLogger(options: {
  level: LogLevel;
  sinks: LogSink[];
  now?: () => Date;
  base?: Record<string, unknown>;
}): Logger {
  const now = options.now ?? (() => new Date());
  const emit = (level: LogLevel, message: string, context?: Record<string, unknown>) => {
    if (LEVELS[level] < LEVELS[options.level]) return;
    const merged = options.base || context ? { ...options.base, ...context } : undefined;
    const record: LogRecord = {
      level,
      message: redactString(message),
      at: now().toISOString(),
      context: merged ? (redact(merged) as Record<string, unknown>) : undefined,
    };
    for (const sink of options.sinks) sink(record);
  };
  return {
    debug: (m, c) => {
      emit('debug', m, c);
    },
    info: (m, c) => {
      emit('info', m, c);
    },
    warn: (m, c) => {
      emit('warn', m, c);
    },
    error: (m, c) => {
      emit('error', m, c);
    },
    child: context => createLogger({ ...options, base: { ...options.base, ...context } }),
  };
}

export function parseLogLevel(value: string | undefined): LogLevel {
  return value && value in LEVELS ? (value as LogLevel) : 'info';
}
