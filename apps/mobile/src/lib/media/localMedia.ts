import { create } from 'zustand';

import type { LocalMedia } from '@domain';

/**
 * Files captured in this session, by media ID, so Draft review can preview what was
 * just recorded. In memory only: cached files may be cleaned up between launches,
 * and seeded or older reports show a "stored securely" placeholder instead.
 */
interface LocalMediaState {
  byId: Record<string, LocalMedia>;
  remember: (media: readonly LocalMedia[]) => void;
}

export const useLocalMedia = create<LocalMediaState>()(set => ({
  byId: {},
  remember: media => {
    set(s => ({
      byId: { ...s.byId, ...Object.fromEntries(media.map(m => [m.mediaId, m])) },
    }));
  },
}));
