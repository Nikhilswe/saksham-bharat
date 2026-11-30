import { ApiError, ERROR_CODES, type ErrorCode } from '@saksham/contracts';
import { ZodError } from 'zod';

/**
 * Typed app errors. Server failures carry a contract `ErrorCode`; the app adds the
 * device-side cases (offline, timeout, permission, cancelled). Every code maps to a
 * localised message key (`errors:<code>`), never to the developer message.
 */
export const CLIENT_ERROR_CODES = [
  'OFFLINE',
  'TIMEOUT',
  'PERMISSION_DENIED',
  'DEVICE_UNAVAILABLE',
  'CANCELLED',
  'UNKNOWN',
] as const;
export type ClientErrorCode = (typeof CLIENT_ERROR_CODES)[number];
export type AppErrorCode = ErrorCode | ClientErrorCode;

const RETRYABLE: ReadonlySet<AppErrorCode> = new Set<AppErrorCode>([
  'OFFLINE',
  'TIMEOUT',
  'RATE_LIMITED',
  'UPSTREAM_UNAVAILABLE',
  'INTERNAL',
  'UNKNOWN',
]);

export class AppError extends Error {
  readonly code: AppErrorCode;
  readonly correlationId?: string;
  readonly fieldErrors?: Record<string, string[]>;
  readonly retryAfterS?: number;

  constructor(
    code: AppErrorCode,
    options: {
      message?: string;
      correlationId?: string;
      fieldErrors?: Record<string, string[]>;
      retryAfterS?: number;
      cause?: unknown;
    } = {},
  ) {
    super(options.message ?? code, { cause: options.cause });
    this.name = 'AppError';
    this.code = code;
    this.correlationId = options.correlationId;
    this.fieldErrors = options.fieldErrors;
    this.retryAfterS = options.retryAfterS;
  }

  get retryable(): boolean {
    return RETRYABLE.has(this.code);
  }

  /** Builds an AppError from a contract `ApiError` response body. */
  static fromApi(body: ApiError): AppError {
    return new AppError(body.code, {
      message: body.message,
      correlationId: body.correlationId,
      fieldErrors: body.fieldErrors,
      retryAfterS: body.retryAfterS,
    });
  }
}

function isErrorCode(value: unknown): value is ErrorCode {
  return typeof value === 'string' && (ERROR_CODES as readonly string[]).includes(value);
}

/** Normalises anything thrown into an AppError. */
export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  if (error instanceof ZodError) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of error.issues) {
      const key = issue.path.join('.');
      (fieldErrors[key] ??= []).push(issue.message);
    }
    return new AppError('VALIDATION_FAILED', { fieldErrors, cause: error });
  }
  const parsed = ApiError.safeParse(error);
  if (parsed.success) return AppError.fromApi(parsed.data);
  if (error instanceof Error) {
    if (error.name === 'AbortError') return new AppError('CANCELLED', { cause: error });
    const code = (error as { code?: unknown }).code;
    if (isErrorCode(code))
      return new AppError(code, { message: error.message, cause: error });
  }
  return new AppError('UNKNOWN', { cause: error });
}

/** i18n key (in the `errors` namespace) for an error's citizen-facing message. */
export function errorMessageKey(error: unknown): `errors:${AppErrorCode}` {
  return `errors:${toAppError(error).code}`;
}

export function isRetryable(error: unknown): boolean {
  return toAppError(error).retryable;
}
