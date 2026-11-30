import Config from 'react-native-config';

import type { AppConfig } from './di/container';

/** Build-time config from the flavor's env file (react-native-config). */
export const appConfig: AppConfig = {
  appEnv: Config.APP_ENV,
  dataSource: Config.DATA_SOURCE,
  apiBaseUrl: Config.API_BASE_URL,
  betaOtpCode: Config.BETA_OTP_CODE,
  mockProfile: Config.MOCK_PROFILE,
  logLevel: Config.LOG_LEVEL,
};

/** Dev tools (gallery, mock switches) are a dev-flavor, debug-build feature (ADR 0005). */
export const isGalleryEnabled = (env: string | undefined, dev: boolean) =>
  dev && env === 'dev';

export const devToolsEnabled = isGalleryEnabled(appConfig.appEnv, __DEV__);
