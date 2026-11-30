import type { Clock, IdGenerator, KeyValueStore } from './ports';

/** Test doubles for the domain's small ports. Tests only; not exported from '@domain'. */
export function memoryStore(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getString: key => data.get(key),
    setString: (key, value) => {
      data.set(key, value);
    },
    remove: key => {
      data.delete(key);
    },
  };
}

export function fixedClock(iso = '2026-11-28T09:30:00.000Z'): Clock & {
  advance: (ms: number) => void;
} {
  let now = Date.parse(iso);
  return {
    now: () => new Date(now),
    advance: ms => {
      now += ms;
    },
  };
}

/** Valid, sequential v4 UUIDs. */
export function sequentialIds(): IdGenerator {
  let n = 0;
  return {
    uuid: () => {
      n += 1;
      return `00000000-0000-4000-8000-${n.toString().padStart(12, '0')}`;
    },
  };
}
