import { z } from 'zod';

/** Headers every write request carries (backend brief §3). */
export const IDEMPOTENCY_KEY_HEADER = 'Idempotency-Key';
/** Traces one user action from app → API → pipeline → portal (backend brief §2). */
export const CORRELATION_ID_HEADER = 'X-Correlation-Id';

/** Server-issued identifiers are UUIDs. Client-generated ones (media, idempotency) too. */
export const Uuid = z.uuid();

/** ISO-8601 timestamp with offset, e.g. `2026-11-28T09:30:00.000Z`. */
export const Timestamp = z.iso.datetime({ offset: true });

/**
 * Languages: English plus the 22 languages of the Eighth Schedule, as BCP 47 codes.
 * Both the UI locale and a citizen's spoken language use this list.
 */
export const LANGUAGE_CODES = [
  'en',
  'as', // Assamese
  'bn', // Bengali
  'brx', // Bodo
  'doi', // Dogri
  'gu', // Gujarati
  'hi', // Hindi
  'kn', // Kannada
  'ks', // Kashmiri
  'kok', // Konkani
  'mai', // Maithili
  'ml', // Malayalam
  'mni', // Manipuri (Meitei)
  'mr', // Marathi
  'ne', // Nepali
  'or', // Odia
  'pa', // Punjabi
  'sa', // Sanskrit
  'sat', // Santali
  'sd', // Sindhi
  'ta', // Tamil
  'te', // Telugu
  'ur', // Urdu
] as const;
export const LanguageCode = z.enum(LANGUAGE_CODES);
export type LanguageCode = z.infer<typeof LanguageCode>;

/** WGS-84 position with the device's reported accuracy. */
export const GeoPoint = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  /** Horizontal accuracy radius in metres, as reported by the OS. */
  accuracyM: z.number().nonnegative(),
});
export type GeoPoint = z.infer<typeof GeoPoint>;

/** Where a complaint is; `ward` and `city` come from reverse geocoding. */
export const Place = z.object({
  point: GeoPoint,
  ward: z.string().min(1).max(80).optional(),
  city: z.string().min(1).max(80).optional(),
  /** Human-readable address line; may be edited by the citizen. */
  address: z.string().max(240).optional(),
});
export type Place = z.infer<typeof Place>;

/** Machine-readable error codes. The app maps each to a localised message. */
export const ERROR_CODES = [
  'VALIDATION_FAILED',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'ILLEGAL_TRANSITION',
  'CONSENT_REQUIRED',
  'RATE_LIMITED',
  'QUOTA_EXCEEDED',
  'UPSTREAM_UNAVAILABLE',
  'INTERNAL',
] as const;
export const ErrorCode = z.enum(ERROR_CODES);
export type ErrorCode = z.infer<typeof ErrorCode>;

/** The body of every non-2xx response. */
export const ApiError = z.object({
  code: ErrorCode,
  /** Developer-facing message; never shown to citizens as-is. */
  message: z.string(),
  correlationId: z.string().min(1),
  /** Field errors for `VALIDATION_FAILED`, keyed by dotted path. */
  fieldErrors: z.record(z.string(), z.array(z.string())).optional(),
  /** Seconds to wait before retrying (`RATE_LIMITED`, `UPSTREAM_UNAVAILABLE`). */
  retryAfterS: z.number().int().positive().optional(),
});
export type ApiError = z.infer<typeof ApiError>;

/** Cursor pagination for list endpoints. */
export const PageRequest = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.number().int().min(1).max(50).default(20),
});
export const pageOf = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), nextCursor: z.string().min(1).nullable() });
