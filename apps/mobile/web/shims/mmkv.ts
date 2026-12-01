/** react-native-mmkv on the web: the same synchronous key-value API over localStorage. */
export interface MMKV {
  getString(key: string): string | undefined;
  set(key: string, value: string | number | boolean): void;
  remove(key: string): boolean;
  getAllKeys(): string[];
  clearAll(): void;
}

export function createMMKV(options: { id: string }): MMKV {
  const prefix = `${options.id}:`;
  const storage = (): Storage | null => {
    try {
      return window.localStorage;
    } catch {
      return null; // private mode or blocked storage: behave as empty
    }
  };
  return {
    getString: key => storage()?.getItem(prefix + key) ?? undefined,
    set: (key, value) => storage()?.setItem(prefix + key, String(value)),
    remove: key => {
      storage()?.removeItem(prefix + key);
      return true;
    },
    getAllKeys: () =>
      Object.keys(storage() ?? {})
        .filter(k => k.startsWith(prefix))
        .map(k => k.slice(prefix.length)),
    clearAll: () => {
      const s = storage();
      if (!s) return;
      Object.keys(s)
        .filter(k => k.startsWith(prefix))
        .forEach(k => {
          s.removeItem(k);
        });
    },
  };
}
