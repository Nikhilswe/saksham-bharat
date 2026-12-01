import { ApiError, AuthTokens } from '@saksham/contracts';

import { AppError } from '@lib/errors';

import type { KeyValueStore, WriteContext } from '@domain';
import type { Logger } from '@lib/logger';
import type { z } from 'zod';

const TOKENS_KEY = 'http.tokens.v1';
/** Refresh a little early so a request never races the expiry. */
const REFRESH_MARGIN_MS = 60_000;

export interface HttpConfig {
  /** e.g. `https://d123.cloudfront.net` (no trailing slash). */
  baseUrl: string;
  store: KeyValueStore;
  logger: Logger;
  fetch?: typeof fetch;
  /** New correlation ID for reads (writes bring their own in `WriteContext`). */
  newId: () => string;
  now: () => Date;
}

interface RequestOptions<T> {
  method?: 'GET' | 'POST' | 'PATCH';
  body?: unknown;
  /** Writes carry an Idempotency-Key and a correlation ID (backend brief §2–3). */
  ctx?: WriteContext;
  /** Validates the response against the contract; omit for 202/204 replies. */
  schema?: z.ZodType<T>;
  auth?: boolean;
}

/**
 * The one way the app talks to the API: JSON, contract-validated responses, bearer tokens with a
 * single refresh on expiry, and `ApiError` bodies turned into `AppError`. Tokens live in device
 * storage, never in the bundle; there are no API keys in the app.
 */
export class HttpClient {
  private readonly fetchImpl: typeof fetch;
  private refreshing: Promise<AuthTokens | null> | null = null;

  constructor(private readonly config: HttpConfig) {
    // A wrapper, not the bare function: browsers throw "Illegal invocation" when `fetch` is called
    // as a method of another object.
    this.fetchImpl = config.fetch ?? ((input, init) => fetch(input, init));
  }

  // ---- tokens ------------------------------------------------------------------------------

  tokens(): AuthTokens | null {
    const raw = this.config.store.getString(TOKENS_KEY);
    if (!raw) return null;
    try {
      const parsed = AuthTokens.safeParse(JSON.parse(raw));
      return parsed.success ? parsed.data : null;
    } catch {
      return null;
    }
  }

  saveTokens(tokens: AuthTokens): void {
    this.config.store.setString(TOKENS_KEY, JSON.stringify(tokens));
  }

  clearTokens(): void {
    this.config.store.remove(TOKENS_KEY);
  }

  // ---- requests ----------------------------------------------------------------------------

  async request<T>(path: string, options: RequestOptions<T> = {}): Promise<T> {
    const response = await this.send(
      path,
      options,
      await this.accessToken(options.auth ?? true),
    );
    if (response.status === 401 && (options.auth ?? true)) {
      // The access token expired between our check and the server's: refresh once and retry.
      const refreshed = await this.refresh();
      if (!refreshed) throw new AppError('UNAUTHENTICATED');
      return this.parse(
        await this.send(path, options, refreshed.accessToken),
        options.schema,
      );
    }
    return this.parse(response, options.schema);
  }

  private async send<T>(path: string, options: RequestOptions<T>, token: string | null) {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'X-Correlation-Id': options.ctx?.correlationId ?? this.config.newId(),
    };
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    if (options.ctx) headers['Idempotency-Key'] = options.ctx.idempotencyKey;
    if (token) headers.Authorization = `Bearer ${token}`;
    try {
      return await this.fetchImpl(`${this.config.baseUrl}${path}`, {
        method: options.method ?? (options.body === undefined ? 'GET' : 'POST'),
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
      });
    } catch (cause) {
      throw new AppError('OFFLINE', { cause });
    }
  }

  private async parse<T>(response: Response, schema?: z.ZodType<T>): Promise<T> {
    const text = await response.text();
    const json: unknown = text ? safeJson(text) : undefined;
    if (!response.ok) {
      const error = ApiError.safeParse(json);
      if (error.success) throw AppError.fromApi(error.data);
      throw new AppError(response.status >= 500 ? 'UPSTREAM_UNAVAILABLE' : 'UNKNOWN', {
        message: `HTTP ${response.status}`,
      });
    }
    if (!schema) return undefined as T;
    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      this.config.logger.error('API response broke the contract', {
        issues: parsed.error.issues.length,
      });
      throw new AppError('UNKNOWN', {
        message: 'Unexpected response from the server',
        cause: parsed.error,
      });
    }
    return parsed.data;
  }

  private async accessToken(required: boolean): Promise<string | null> {
    if (!required) return null;
    const tokens = this.tokens();
    if (!tokens) throw new AppError('UNAUTHENTICATED');
    if (
      new Date(tokens.expiresAt).getTime() - REFRESH_MARGIN_MS >
      this.config.now().getTime()
    ) {
      return tokens.accessToken;
    }
    return (await this.refresh())?.accessToken ?? null;
  }

  /** One refresh at a time, however many requests notice the expiry together. */
  private refresh(): Promise<AuthTokens | null> {
    this.refreshing ??= (async () => {
      const current = this.tokens();
      if (!current) return null;
      try {
        const response = await this.send(
          '/v1/auth/refresh',
          { body: { refreshToken: current.refreshToken } },
          null,
        );
        if (response.status === 401) {
          this.clearTokens();
          return null;
        }
        const tokens = await this.parse(response, AuthTokens);
        this.saveTokens(tokens);
        return tokens;
      } finally {
        this.refreshing = null;
      }
    })();
    return this.refreshing;
  }
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
