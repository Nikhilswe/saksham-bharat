import { Platform } from 'react-native';

import { createHttpServices } from '@data/http';
import { createMockServices, type MockProfile } from '@data/mock';
import { systemClock, uuidGenerator } from '@lib/ids';
import { consoleSink, createLogger, parseLogLevel, type Logger } from '@lib/logger';
import { kvStore } from '@lib/storage';

import pkg from '../../../package.json';

import type { KeyValueStore, Services } from '@domain';

export interface AppConfig {
  appEnv: string | undefined;
  dataSource: string | undefined;
  /** API origin for DATA_SOURCE=http; empty means same origin (the web build). */
  apiBaseUrl: string | undefined;
  /** Beta preview: shared sign-in code shown on the code screen (never set in production). */
  betaOtpCode?: string | undefined;
  mockProfile: string | undefined;
  logLevel: string | undefined;
}

export function parseMockProfile(value: string | undefined): MockProfile {
  return value === 'e2e' ? 'e2e' : 'default';
}

export function createAppLogger(config: AppConfig): Logger {
  return createLogger({
    level: parseLogLevel(config.logLevel),
    sinks: [consoleSink],
    base: { env: config.appEnv },
  });
}

function platformOf(): 'ios' | 'android' | 'web' {
  return Platform.OS === 'ios' || Platform.OS === 'web' ? Platform.OS : 'android';
}

/**
 * Composition root (ADR 0004): `DATA_SOURCE=http` wires the real API (no keys in the app; the
 * backend holds them), anything else the mock adapters.
 */
export function createContainer(
  config: AppConfig,
  deps: { store?: KeyValueStore; logger?: Logger } = {},
): Services {
  const logger = deps.logger ?? createAppLogger(config);
  const store = deps.store ?? kvStore();
  const auditContext = { platform: platformOf(), appVersion: pkg.version };
  if (config.dataSource === 'http') {
    return createHttpServices({
      baseUrl: (config.apiBaseUrl ?? '').replace(/\/$/, ''),
      store,
      clock: systemClock,
      ids: uuidGenerator,
      logger,
      auditContext,
      betaOtpCode: config.betaOtpCode,
    });
  }
  return createMockServices({
    profile: parseMockProfile(config.mockProfile),
    store,
    clock: systemClock,
    ids: uuidGenerator,
    logger,
    auditContext,
  });
}
