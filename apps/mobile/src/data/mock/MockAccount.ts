import {
  AuthTokens,
  IndianMobile,
  maskPhone,
  Profile,
  RecordConsentRequest,
  UpdateProfileRequest,
} from '@saksham/contracts';
import { z } from 'zod';

import { CURRENT_NOTICES } from '@domain';
import { AppError } from '@lib/errors';

import { DEFAULT_PLACE } from './seed';

import type { IdempotencyCache, MockRuntime } from './runtime';
import type {
  AccountService,
  AuthService,
  Clock,
  ConsentService,
  IdGenerator,
  KeyValueStore,
  LocationService,
  Session,
  WriteContext,
} from '@domain';
import type {
  ConsentRecord,
  DataRequest,
  Place,
  RequestOtpResponse,
} from '@saksham/contracts';

const SESSION_KEY = 'mock.session.v1';
const CONSENT_KEY = 'mock.consent.v1';
const DATA_REQUESTS_KEY = 'mock.dataRequests.v1';
export const OTP_LENGTH = 6;
export const RESEND_AFTER_S = 30;
export const OTP_TTL_MS = 5 * 60_000;
export const MAX_OTP_ATTEMPTS = 5;
/** The e2e profile always "sends" this code (ADR 0008). */
export const E2E_OTP = '123456';

interface Challenge {
  phone: string;
  code: string;
  issuedAt: number;
  attempts: number;
}

function readJson<T>(
  store: KeyValueStore,
  key: string,
  schema: z.ZodType<T>,
  fallback: T,
): T {
  const raw = store.getString(key);
  if (!raw) return fallback;
  try {
    const parsed = schema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : fallback;
  } catch {
    return fallback;
  }
}

const StoredSession = z.object({ tokens: AuthTokens, profile: Profile });

/** Cognito-shaped phone-OTP sign-in (backend brief §2). */
export class MockAuthService implements AuthService {
  private readonly challenges = new Map<string, Challenge>();
  private readonly lastIssued = new Map<string, number>();

  constructor(
    private readonly rt: MockRuntime,
    private readonly store: KeyValueStore,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  requestOtp(phone: string, ctx: WriteContext): Promise<RequestOtpResponse> {
    return this.rt.call('auth.requestOtp', () => {
      const e164 = IndianMobile.parse(phone);
      const now = this.clock.now().getTime();
      const last = this.lastIssued.get(e164);
      if (last !== undefined && now - last < RESEND_AFTER_S * 1000) {
        throw new AppError('RATE_LIMITED', {
          retryAfterS: Math.ceil((last + RESEND_AFTER_S * 1000 - now) / 1000),
        });
      }
      const code =
        this.rt.profile === 'e2e'
          ? E2E_OTP
          : Math.floor(this.rt.random() * 10 ** OTP_LENGTH)
              .toString()
              .padStart(OTP_LENGTH, '0');
      const session = this.ids.uuid();
      this.challenges.set(session, { phone: e164, code, issuedAt: now, attempts: 0 });
      this.lastIssued.set(e164, now);
      this.rt.logger.debug('mock: OTP issued', {
        phone: e164,
        correlationId: ctx.correlationId,
      });
      return {
        session,
        resendAfter: new Date(now + RESEND_AFTER_S * 1000).toISOString(),
        codeLength: OTP_LENGTH,
      };
    });
  }

  devCode(session: string): string | undefined {
    return this.challenges.get(session)?.code;
  }

  verifyOtp(
    req: { phone: string; session: string; code: string },
    ctx: WriteContext,
  ): Promise<Session> {
    this.rt.logger.debug('mock: verify OTP', { correlationId: ctx.correlationId });
    return this.rt.call(
      'auth.verifyOtp',
      () => {
        const challenge = this.challenges.get(req.session);
        const now = this.clock.now().getTime();
        if (
          challenge?.phone !== IndianMobile.parse(req.phone) ||
          now - challenge.issuedAt > OTP_TTL_MS
        ) {
          throw new AppError('VALIDATION_FAILED', {
            message: 'expired',
            fieldErrors: { code: ['expired'] },
          });
        }
        if (challenge.attempts >= MAX_OTP_ATTEMPTS)
          throw new AppError('RATE_LIMITED', { retryAfterS: 60 });
        if (challenge.code !== req.code) {
          challenge.attempts += 1;
          throw new AppError('VALIDATION_FAILED', {
            message: 'wrong code',
            fieldErrors: { code: ['mismatch'] },
          });
        }
        this.challenges.delete(req.session);
        const existing = this.read();
        const profile: Profile =
          existing?.profile.phoneMasked === maskPhone(challenge.phone)
            ? existing.profile
            : {
                userId: this.ids.uuid(),
                phoneMasked: maskPhone(challenge.phone),
                name: null,
                language: 'hi',
                city: DEFAULT_PLACE.city ?? null,
                ward: DEFAULT_PLACE.ward ?? null,
                roles: ['citizen'],
              };
        const session: Session = {
          tokens: {
            accessToken: `mock-access-${this.ids.uuid()}`,
            refreshToken: `mock-refresh-${this.ids.uuid()}`,
            expiresAt: new Date(now + 60 * 60_000).toISOString(),
          },
          profile,
        };
        this.store.setString(SESSION_KEY, JSON.stringify(session));
        return session;
      },
      { failable: false },
    );
  }

  private read(): Session | null {
    return readJson(this.store, SESSION_KEY, StoredSession.nullable(), null);
  }

  getSession(): Promise<Session | null> {
    return Promise.resolve(this.read());
  }

  signOut(): Promise<void> {
    this.store.remove(SESSION_KEY);
    return Promise.resolve();
  }

  /** Account updates write through to the stored session's profile. */
  saveProfile(profile: Profile): void {
    const session = this.read();
    if (session)
      this.store.setString(SESSION_KEY, JSON.stringify({ ...session, profile }));
  }
}

const ConsentRecords = z.array(
  z.object({
    id: z.string(),
    purpose: z.enum(CURRENT_NOTICES.map(n => n.purpose) as [string, ...string[]]),
    noticeVersion: z.string(),
    granted: z.boolean(),
    at: z.string(),
  }),
);

/** DPDP consent ledger: append-only, latest decision per purpose wins. */
export class MockConsentService implements ConsentService {
  constructor(
    private readonly rt: MockRuntime,
    private readonly store: KeyValueStore,
    private readonly idem: IdempotencyCache,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  private records(): ConsentRecord[] {
    return readJson(this.store, CONSENT_KEY, ConsentRecords, []) as ConsentRecord[];
  }

  getNotices() {
    return this.rt.call('consent.notices', () => [...CURRENT_NOTICES], {
      failable: false,
    });
  }

  getRecords() {
    return this.rt.call('consent.records', () => this.records(), { failable: false });
  }

  record(req: RecordConsentRequest, ctx: WriteContext): Promise<ConsentRecord[]> {
    return this.idem.run(`consent:${ctx.idempotencyKey}`, () =>
      this.rt.call('consent.record', () => {
        const body = RecordConsentRequest.parse(req);
        const at = this.clock.now().toISOString();
        const added = body.decisions.map(d => ({ id: this.ids.uuid(), ...d, at }));
        this.store.setString(CONSENT_KEY, JSON.stringify([...this.records(), ...added]));
        return added;
      }),
    );
  }

  clear(): void {
    this.store.remove(CONSENT_KEY);
  }
}

const DataRequests = z.array(
  z.object({
    id: z.string(),
    kind: z.enum(['export', 'delete']),
    status: z.enum(['received', 'in_progress', 'completed']),
    requestedAt: z.string(),
    completedAt: z.string().nullable(),
  }),
);

export class MockAccountService implements AccountService {
  constructor(
    private readonly rt: MockRuntime,
    private readonly auth: MockAuthService,
    private readonly store: KeyValueStore,
    private readonly idem: IdempotencyCache,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  private async session(): Promise<Session> {
    const s = await this.auth.getSession();
    if (!s) throw new AppError('UNAUTHENTICATED');
    return s;
  }

  getProfile() {
    return this.rt.call('account.profile', async () => (await this.session()).profile);
  }

  updateProfile(req: z.input<typeof UpdateProfileRequest>, ctx: WriteContext) {
    return this.idem.run(`profile:${ctx.idempotencyKey}`, () =>
      this.rt.call('account.updateProfile', async () => {
        const changes = UpdateProfileRequest.parse(req);
        const profile = { ...(await this.session()).profile, ...changes };
        this.auth.saveProfile(profile);
        return profile;
      }),
    );
  }

  private list(): DataRequest[] {
    return readJson(this.store, DATA_REQUESTS_KEY, DataRequests, []);
  }

  requestData(kind: DataRequest['kind'], ctx: WriteContext): Promise<DataRequest> {
    return this.idem.run(`data:${ctx.idempotencyKey}`, () =>
      this.rt.call('account.requestData', () => {
        const open = this.list().find(r => r.kind === kind && r.status !== 'completed');
        if (open) return open;
        const request: DataRequest = {
          id: this.ids.uuid(),
          kind,
          status: 'received',
          requestedAt: this.clock.now().toISOString(),
          completedAt: null,
        };
        this.store.setString(
          DATA_REQUESTS_KEY,
          JSON.stringify([request, ...this.list()]),
        );
        return request;
      }),
    );
  }

  listDataRequests() {
    return this.rt.call('account.dataRequests', () => this.list(), { failable: false });
  }
}

/** A fix near Connaught Place; the `default` profile occasionally fails to get one. */
export class MockLocationService implements LocationService {
  constructor(private readonly rt: MockRuntime) {}

  getCurrentPlace(): Promise<Place> {
    return this.rt.call('location.current', () => {
      const jitter = () => (this.rt.random() - 0.5) * 0.002;
      return {
        ...DEFAULT_PLACE,
        point: {
          lat: DEFAULT_PLACE.point.lat + jitter(),
          lng: DEFAULT_PLACE.point.lng + jitter(),
          accuracyM: Math.round(8 + this.rt.random() * 20),
        },
      };
    });
  }
}
