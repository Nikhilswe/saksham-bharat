import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { zustandStorage } from './storage';

import type { UiLanguage } from './i18n/registry';

/** Matches the design system's `ThemePreference`. */
export type ThemeMode = 'system' | 'light' | 'dark';

export interface SettingsState {
  theme: ThemeMode;
  /** null = follow the device language. */
  language: UiLanguage | null;
  /** Onboarding's permission-priming step has been seen. */
  permissionsPrimed: boolean;
  setTheme: (theme: ThemeMode) => void;
  setLanguage: (language: UiLanguage | null) => void;
  setPermissionsPrimed: (primed: boolean) => void;
  reset: () => void;
}

const DEFAULTS = { theme: 'system', language: null, permissionsPrimed: false } as const;

/** Device preferences (ADR 0003: device-local state lives in Zustand, persisted on MMKV). */
export const useSettings = create<SettingsState>()(
  persist(
    set => ({
      ...DEFAULTS,
      setTheme: theme => set({ theme }),
      setLanguage: language => set({ language }),
      setPermissionsPrimed: permissionsPrimed => set({ permissionsPrimed }),
      reset: () => set(DEFAULTS),
    }),
    {
      name: 'settings.v1',
      storage: zustandStorage,
      partialize: s => ({
        theme: s.theme,
        language: s.language,
        permissionsPrimed: s.permissionsPrimed,
      }),
    },
  ),
);
