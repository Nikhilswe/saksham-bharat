import { z } from 'zod';

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

type TokenStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Single HTTP boundary: tokens, correlation IDs, typed decoding and server errors live here. */
export class ApiClient {
  constructor(private readonly storage: TokenStore = window.localStorage) {}

  async request<T>(
    path: string,
    schema: z.ZodType<T>,
    init: RequestInit = {},
  ): Promise<T> {
    const token = this.storage.getItem('saksham.access-token');
    const headers = new Headers(init.headers);
    headers.set('Accept', 'application/json');
    headers.set('X-Correlation-Id', crypto.randomUUID());
    if (init.body !== undefined) headers.set('Content-Type', 'application/json');
    if (token) headers.set('Authorization', `Bearer ${token}`);

    const response = await fetch(path, { ...init, headers });
    const body: unknown =
      response.status === 204 ? undefined : await response.json().catch(() => undefined);
    if (!response.ok) {
      const message =
        z.object({ message: z.string() }).safeParse(body).data?.message ??
        'Request failed';
      if (response.status === 401) this.storage.removeItem('saksham.access-token');
      throw new ApiError(response.status, message);
    }
    return schema.parse(body);
  }

  setAccessToken(token: string): void {
    this.storage.setItem('saksham.access-token', token);
  }

  clearSession(): void {
    this.storage.removeItem('saksham.access-token');
  }
}
