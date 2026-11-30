import type { Resources } from './resources';

// Types every `t()` key from the English bundles (ADR 0007). A typo is a type error.
declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'common';
    resources: Resources;
  }
}
