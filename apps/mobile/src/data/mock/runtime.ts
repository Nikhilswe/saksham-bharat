import { AppError } from '@lib/errors';

import type { MockControls } from '@domain';
import type { Logger } from '@lib/logger';

/**
 * Shared behaviour of every mock adapter: simulated latency, random transient
 * failures and an offline switch, so the UI's loading, error and offline states are
 * all reachable (brief §4).
 *
 * - `default`: 250–900 ms latency, 4% transient failures.
 * - `e2e`: fixed 60 ms latency, no random failures, seeded randomness (ADR 0008).
 * - `test`: no latency, no failures (unit tests).
 */
export type MockProfile = 'default' | 'e2e' | 'test';

interface ProfileSettings {
  latency: [min: number, max: number];
  failureRate: number;
  /** How long the drafting pipeline "takes". */
  draftingMs: number;
}

export const PROFILES: Record<MockProfile, ProfileSettings> = {
  default: { latency: [250, 900], failureRate: 0.04, draftingMs: 3500 },
  e2e: { latency: [60, 60], failureRate: 0, draftingMs: 600 },
  test: { latency: [0, 0], failureRate: 0, draftingMs: 0 },
};

/** Small seeded PRNG (mulberry32), so `e2e` runs are reproducible. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class MockRuntime implements MockControls {
  readonly profile: 'default' | 'e2e';
  readonly settings: ProfileSettings;
  readonly random: () => number;
  private offline = false;
  private rate: number;
  private readonly listeners = new Set<() => void>();
  private readonly resetters: (() => void)[] = [];

  constructor(
    profile: MockProfile,
    readonly logger: Logger,
    options: { random?: () => number } = {},
  ) {
    this.profile = profile === 'e2e' ? 'e2e' : 'default';
    this.settings = PROFILES[profile];
    this.rate = this.settings.failureRate;
    this.random =
      options.random ?? (profile === 'default' ? Math.random : seededRandom(42));
  }

  isOffline(): boolean {
    return this.offline;
  }

  setOffline(offline: boolean): void {
    this.offline = offline;
    this.emit();
  }

  failureRate(): number {
    return this.rate;
  }

  setFailureRate(rate: number): void {
    this.rate = Math.min(1, Math.max(0, rate));
    this.emit();
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Adapters register how to clear their state; `reset` runs them all. */
  onReset(fn: () => void): void {
    this.resetters.push(fn);
  }

  reset(): void {
    for (const fn of this.resetters) fn();
    this.emit();
  }

  private emit(): void {
    for (const l of this.listeners) l();
  }

  latencyMs(): number {
    const [min, max] = this.settings.latency;
    return Math.round(min + (max - min) * this.random());
  }

  /**
   * Runs `fn` like a network call: waits, then fails if offline or (randomly) with a
   * transient upstream error, then resolves with `fn`'s result.
   */
  async call<T>(
    name: string,
    fn: () => T | Promise<T>,
    options: { failable?: boolean } = {},
  ): Promise<T> {
    const ms = this.latencyMs();
    if (ms > 0)
      await new Promise<void>(resolve =>
        setTimeout(() => {
          resolve();
        }, ms),
      );
    if (this.offline) throw new AppError('OFFLINE', { message: `${name}: offline` });
    if ((options.failable ?? true) && this.rate > 0 && this.random() < this.rate) {
      this.logger.warn('mock: injected failure', { call: name });
      throw new AppError('UPSTREAM_UNAVAILABLE', {
        message: `${name}: injected failure`,
        retryAfterS: 1,
      });
    }
    return fn();
  }
}

/**
 * Remembers the result of each write by idempotency key, so a retried request returns
 * the first result instead of acting twice (what the backend must do too).
 */
/**
 * Mirrors the API's Idempotency-Key rule: a retry with the same key replays the first result, and
 * reusing a key for a *different* operation is a CONFLICT. Keys are passed as `<operation>:<key>`.
 */
export class IdempotencyCache {
  private readonly results = new Map<string, unknown>();
  private readonly operationOf = new Map<string, string>();

  async run<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const split = key.lastIndexOf(':');
    const operation = key.slice(0, split);
    const raw = key.slice(split + 1);
    const owner = this.operationOf.get(raw);
    if (owner !== undefined && owner !== operation) {
      throw new AppError('CONFLICT', {
        message: 'Idempotency-Key was already used for a different request',
      });
    }
    this.operationOf.set(raw, operation);
    if (this.results.has(key)) return this.results.get(key) as T;
    const result = await fn();
    this.results.set(key, result);
    return result;
  }
}
