import { createMMKV, type MMKV } from 'react-native-mmkv';
import { createJSONStorage, type StateStorage } from 'zustand/middleware';

import type { KeyValueStore } from '@domain';

/**
 * Device storage on MMKV (ADR 0003): Zustand's persisted stores and the audit queue.
 * Not for secrets: real auth tokens belong in the Keychain/Keystore (docs/native.md).
 * Under Jest, MMKV swaps itself for an in-memory store.
 */
let instance: MMKV | null = null;

export function appStorage(): MMKV {
  instance ??= createMMKV({ id: 'saksham.app' });
  return instance;
}

export function kvStore(mmkv: MMKV = appStorage()): KeyValueStore {
  return {
    getString: key => mmkv.getString(key),
    setString: (key, value) => {
      mmkv.set(key, value);
    },
    remove: key => {
      mmkv.remove(key);
    },
  };
}

const stateStorage: StateStorage = {
  getItem: key => appStorage().getString(key) ?? null,
  setItem: (key, value) => {
    appStorage().set(key, value);
  },
  removeItem: key => {
    appStorage().remove(key);
  },
};

/** JSON storage for `zustand/middleware` `persist`. */
export const zustandStorage = createJSONStorage(() => stateStorage);
