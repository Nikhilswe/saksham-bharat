import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import Geolocation from '@react-native-community/geolocation';
import { ClientAuditEvents } from '@saksham/contracts';

import { AuditQueue, CLIENT_AUDIT_MAX_BATCH, toClientAuditEvent } from '@domain';
import { AppError } from '@lib/errors';

import {
  HttpAccountService,
  HttpAuthService,
  HttpBillingService,
  HttpComplaintRepository,
  HttpConsentService,
  HttpMediaUploader,
} from './adapters';
import { HttpClient } from './client';

import type {
  AuditContext,
  AuditSink,
  Clock,
  IdGenerator,
  KeyValueStore,
  LocationService,
  MediaFileService,
  Services,
  SpeechService,
} from '@domain';
import type { Logger } from '@lib/logger';

export interface HttpServicesConfig {
  /** API origin, e.g. `https://d123.cloudfront.net`; empty on the web (same origin). */
  baseUrl: string;
  store: KeyValueStore;
  clock: Clock;
  ids: IdGenerator;
  logger: Logger;
  auditContext: AuditContext;
  /** Beta preview: the shared sign-in code to show on the code screen. */
  betaOtpCode?: string;
}

/** Reads a local file (file://, blob: or content URI) as a Blob. */
async function readFile(uri: string): Promise<Blob> {
  const response = await fetch(uri);
  if (!response.ok && response.status !== 0)
    throw new AppError('DEVICE_UNAVAILABLE', { message: 'File unreadable' });
  return response.blob();
}

const mediaFiles: MediaFileService = {
  async sha256(uri) {
    const bytes = new Uint8Array(await (await fetch(uri)).arrayBuffer());
    return bytesToHex(sha256(bytes));
  },
  async sizeBytes(uri) {
    return (await readFile(uri)).size;
  },
};

/** Device GPS. The ward and city are not reverse-geocoded on the device; routing works without them. */
const location: LocationService = {
  getCurrentPlace: ({ timeoutMs }) =>
    new Promise((resolve, reject) => {
      Geolocation.getCurrentPosition(
        pos => {
          resolve({
            point: {
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
              accuracyM: Math.max(1, Math.round(pos.coords.accuracy)),
            },
          });
        },
        error => {
          reject(
            new AppError(error.code === 1 ? 'PERMISSION_DENIED' : 'TIMEOUT', {
              message: error.message,
            }),
          );
        },
        { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 30_000 },
      );
    }),
};

/**
 * No live transcript: speech is transcribed on the server after upload, and the draft shows what
 * was heard. The voice screen still records and shows its waveform.
 */
const speech: SpeechService = {
  start: () => {
    const empty = {
      language: 'en' as const,
      languageConfidence: 0,
      original: '',
      english: '',
      final: true,
    };
    return {
      pause: () => undefined,
      resume: () => undefined,
      stop: () => Promise.resolve(empty),
      cancel: () => undefined,
    };
  },
};

/** Every port backed by the real API (DATA_SOURCE=http). No API keys live in the app. */
export function createHttpServices(config: HttpServicesConfig): Services {
  const { store, clock, ids, logger } = config;
  const http = new HttpClient({
    baseUrl: config.baseUrl,
    store,
    logger,
    newId: () => ids.uuid(),
    now: () => clock.now(),
  });
  const auth = new HttpAuthService(http, store, config.betaOtpCode);
  let actorId: string | null = null;
  void auth.getSession().then(s => {
    actorId = s?.profile.userId ?? null;
  });
  const sink: AuditSink = {
    send: async events => {
      for (let i = 0; i < events.length; i += CLIENT_AUDIT_MAX_BATCH) {
        const body = ClientAuditEvents.parse({
          events: events.slice(i, i + CLIENT_AUDIT_MAX_BATCH).map(toClientAuditEvent),
        });
        await http.request('/v1/audit-events', {
          body,
          ctx: { idempotencyKey: ids.uuid(), correlationId: ids.uuid() },
        });
      }
    },
  };
  return {
    complaints: new HttpComplaintRepository(http),
    media: new HttpMediaUploader(http, readFile),
    mediaFiles,
    speech,
    location,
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
      devCode: () => auth.devCode(),
    },
    consent: new HttpConsentService(http),
    account: new HttpAccountService(http, store),
    billing: new HttpBillingService(http),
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
  };
}
