import { v4 } from 'uuid';

import type { Clock, IdGenerator } from '@domain';

/** Random v4 UUIDs (crypto.getRandomValues, polyfilled in index.js). */
export const uuidGenerator: IdGenerator = { uuid: () => v4() };

export const systemClock: Clock = { now: () => new Date() };
