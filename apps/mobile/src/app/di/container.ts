import { Platform } from 'react-native';

import { createMockServices, type MockProfile } from '@data/mock';
import { systemClock, uuidGenerator } from '@lib/ids';
import { consoleSink, createLogger, parseLogLevel, type Logger } from '@lib/logger';
import { kvStore } from '@lib/storage';

import pkg from '../../../package.json';

import type { KeyValueStore, Services } from '@domain';

export interface AppConfig {
  appEnv: string | undefined;
  dataSource: string | undefined;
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

/**
 * Composition root (ADR 0004). Phase 1 wires the mock adapters; Phase 2 adds the
 * HTTP adapters behind `DATA_SOURCE=http`, which is the one-line swap.
 */
export function createContainer(
  config: AppConfig,
  deps: { store?: KeyValueStore; logger?: Logger } = {},
): Services {
  const logger = deps.logger ?? createAppLogger(config);
  if (config.dataSource && config.dataSource !== 'mock') {
    logger.warn('DATA_SOURCE=http is not available in Phase 1; using mocks', {
      dataSource: config.dataSource,
    });
  }
  return createMockServices({
    profile: parseMockProfile(config.mockProfile),
    store: deps.store ?? kvStore(),
    clock: systemClock,
    ids: uuidGenerator,
    logger,
    auditContext: {
      platform: Platform.OS === 'ios' ? 'ios' : 'android',
      appVersion: pkg.version,
    },
  });
}
