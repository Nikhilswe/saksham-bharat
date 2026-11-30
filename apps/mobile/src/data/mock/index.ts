import { ClientAuditEvents } from '@saksham/contracts';

import { AuditQueue, CLIENT_AUDIT_MAX_BATCH, toClientAuditEvent } from '@domain';
import { AppError } from '@lib/errors';

import { MockBackend } from './backend';
import {
  MockAccountService,
  MockAuthService,
  MockConsentService,
  MockLocationService,
} from './MockAccount';
import { MockBillingService } from './MockBilling';
import { MockComplaintRepository } from './MockComplaintRepository';
import { MockMediaFiles, MockMediaUploader } from './MockMedia';
import { MockSpeechService } from './MockSpeechService';
import { IdempotencyCache, MockRuntime, type MockProfile } from './runtime';

import type {
  AuditContext,
  AuditSink,
  ClientAuditEventWire,
  Clock,
  IdGenerator,
  KeyValueStore,
  Services,
} from '@domain';
import type { Logger } from '@lib/logger';

export { MockRuntime, seededRandom, PROFILES } from './runtime';
export type { MockProfile } from './runtime';
export { E2E_OTP } from './MockAccount';
export { MOCK_PLAN_OFFERS, MockBillingService } from './MockBilling';

export interface MockConfig {
  profile: MockProfile;
  store: KeyValueStore;
  clock: Clock;
  ids: IdGenerator;
  logger: Logger;
  auditContext: AuditContext;
  random?: () => number;
}

/** Every port backed by the mocks, sharing one simulated backend (Phase 1). */
export function createMockServices(
  config: MockConfig,
): Services & { mock: MockRuntime; billing: MockBillingService } {
  const { store, clock, ids, logger } = config;
  const rt = new MockRuntime(config.profile, logger, { random: config.random });
  const idem = new IdempotencyCache();
  const db = new MockBackend(store, clock);
  const auth = new MockAuthService(rt, store, clock, ids);
  let actorId: string | null = null;
  void auth.getSession().then(s => {
    actorId = s?.profile.userId ?? null;
  });

  const consent = new MockConsentService(rt, store, idem, clock, ids);
  const billing = new MockBillingService(rt, db, store, idem, clock, ids);
  rt.onReset(() => {
    db.reset();
    consent.clear();
    billing.reset();
    store.remove('mock.dataRequests.v1');
    void auth.signOut();
    actorId = null;
  });

  // Sends exactly what the backend accepts: `{ events: ClientAuditEvent[] }`, ≤ 100 per call.
  const sink: AuditSink & { sent: ClientAuditEventWire[] } = {
    sent: [],
    send: events =>
      rt.call('audit.send', () => {
        if (events.length > CLIENT_AUDIT_MAX_BATCH) {
          throw new AppError('VALIDATION_FAILED', { message: 'Too many audit events' });
        }
        const body = ClientAuditEvents.parse({ events: events.map(toClientAuditEvent) });
        sink.sent.push(...body.events);
        logger.debug('mock: audit batch sent', { count: body.events.length });
      }),
  };

  return {
    complaints: new MockComplaintRepository(rt, db, idem, clock, ids, () => {
      billing.assertQuota();
    }),
    media: new MockMediaUploader(rt, db, idem, clock),
    mediaFiles: new MockMediaFiles(),
    speech: new MockSpeechService(rt),
    location: new MockLocationService(rt),
    auth: {
      requestOtp: (phone, ctx) => auth.requestOtp(phone, ctx),
      verifyOtp: async (req, ctx) => {
        const session = await auth.verifyOtp(req, ctx);
        actorId = session.profile.userId;
        return session;
      },
      getSession: () => auth.getSession(),
      signOut: async () => {
        await auth.signOut();
        actorId = null;
      },
      devCode: session => auth.devCode(session),
    },
    consent,
    account: new MockAccountService(rt, auth, store, idem, clock, ids),
    billing,
    analytics: {
      track: event => {
        logger.debug('analytics', { event: event.name, ...event.props });
      },
      screen: screen => {
        logger.debug('analytics: screen', { screen });
      },
    },
    audit: new AuditQueue({
      store,
      sink,
      clock,
      ids,
      context: config.auditContext,
      actorId: () => actorId,
    }),
    clock,
    ids,
    mock: rt,
  };
}
