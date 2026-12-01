// Global test setup. Native module mocks are added here as features need them.
import 'react-native-gesture-handler/jestSetup';
import { setUpTests } from 'react-native-reanimated';

import type * as ReactNative from 'react-native';
import type safeAreaMock from 'react-native-safe-area-context/jest/mock';

setUpTests();

jest.mock('react-native-config', () => ({ APP_ENV: 'test' }));

jest.mock(
  'react-native-safe-area-context',
  () =>
    jest.requireActual<{ default: typeof safeAreaMock }>(
      'react-native-safe-area-context/jest/mock',
    ).default,
);

jest.mock('react-native-haptic-feedback', () => ({ trigger: jest.fn() }));
// Native module; tests that need a fix stub getCurrentPosition themselves.
jest.mock('@react-native-community/geolocation', () => ({
  getCurrentPosition: jest.fn(),
  setRNConfiguration: jest.fn(),
}));

jest.mock('@react-native-community/blur', () => {
  const { View } = jest.requireActual<typeof ReactNative>('react-native');
  return { BlurView: View };
});

// Libraries that ship their own Jest mocks.
jest.mock('react-native-localize', () =>
  jest.requireActual<object>('react-native-localize/mock/jest'),
);
jest.mock('react-native-permissions', () =>
  jest.requireActual<object>('react-native-permissions/mock'),
);
jest.mock('@react-native-community/netinfo', () =>
  jest.requireActual<object>('@react-native-community/netinfo/jest/netinfo-mock.js'),
);
jest.mock('react-native-keyboard-controller', () =>
  jest.requireActual<object>('react-native-keyboard-controller/jest'),
);

// Nitro has no native side under Jest. MMKV imports it at load time but uses its own
// in-memory store in tests; the Nitro media modules are mocked below.
jest.mock('react-native-nitro-modules', () => ({
  NitroModules: {
    createHybridObject: jest.fn(() => {
      throw new Error('Nitro hybrid objects are not available in tests');
    }),
  },
  callback: <T>(fn: T) => fn,
}));

// Native media modules: features are tested against these fakes, never real hardware.
jest.mock('react-native-image-picker', () => ({
  launchCamera: jest.fn(() => Promise.resolve({ didCancel: true })),
  launchImageLibrary: jest.fn(() => Promise.resolve({ didCancel: true })),
}));

jest.mock('react-native-nitro-sound', () => ({
  createSound: () => ({
    setSubscriptionDuration: jest.fn(),
    addRecordBackListener: jest.fn(),
    removeRecordBackListener: jest.fn(),
    startRecorder: jest.fn(() => Promise.resolve('file:///cache/voice.m4a')),
    pauseRecorder: jest.fn(() => Promise.resolve('')),
    resumeRecorder: jest.fn(() => Promise.resolve('')),
    stopRecorder: jest.fn(() => Promise.resolve('file:///cache/voice.m4a')),
  }),
}));

jest.mock('react-native-video', () => {
  const { View } = jest.requireActual<typeof ReactNative>('react-native');
  return { __esModule: true, default: View };
});

jest.mock('react-native-vision-camera', () => {
  const { View } = jest.requireActual<typeof ReactNative>('react-native');
  return {
    Camera: View,
    useCameraDevice: () => undefined,
    useCameraPermission: () => ({ hasPermission: false, requestPermission: jest.fn() }),
    useMicrophonePermission: () => ({
      hasPermission: false,
      requestPermission: jest.fn(),
    }),
    useVideoOutput: () => ({ createRecorder: jest.fn() }),
    CommonResolutions: { HD_16_9: { width: 720, height: 1280 } },
  };
});
