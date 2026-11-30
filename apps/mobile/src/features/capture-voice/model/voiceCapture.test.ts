import {
  addImages,
  canContinue,
  MAX_IMAGES,
  remainingImages,
  removeImage,
  reportMedia,
  showLanguageBadge,
} from './voiceCapture';

import type { LocalMedia } from '@domain';

const image = (n: number): LocalMedia => ({
  mediaId: `00000000-0000-4000-8000-00000000000${n}`,
  kind: 'image',
  uri: `file:///c/${n}.jpg`,
  mimeType: 'image/jpeg',
  sizeBytes: 10,
});
const audio: LocalMedia = {
  ...image(9),
  kind: 'audio',
  uri: 'file:///c/a.m4a',
  mimeType: 'audio/mp4',
};

describe('voice capture model', () => {
  it('caps photos at five, skips duplicates and non-images', () => {
    const three = addImages([], [image(1), image(2), image(3)]);
    expect(remainingImages(three)).toBe(2);
    const capped = addImages(three, [image(3), image(4), image(5), image(6), audio]);
    expect(capped).toHaveLength(MAX_IMAGES);
    expect(capped.map(i => i.mediaId)).not.toContain(audio.mediaId);
    expect(remainingImages(capped)).toBe(0);
    expect(removeImage(capped, image(1).mediaId)).toHaveLength(4);
  });

  it('needs speech or a photo to report, and speech to add details', () => {
    expect(canContinue({ purpose: 'report', spoke: false, images: 0 })).toBe(false);
    expect(canContinue({ purpose: 'report', spoke: false, images: 1 })).toBe(true);
    expect(canContinue({ purpose: 'addDetails', spoke: false, images: 3 })).toBe(false);
    expect(canContinue({ purpose: 'addDetails', spoke: true, images: 0 })).toBe(true);
  });

  it('shows the language badge once confident', () => {
    const t = {
      language: 'hi' as const,
      languageConfidence: 0.8,
      original: 'नमस्ते',
      english: 'Hello',
      final: false,
    };
    expect(showLanguageBadge(t)).toBe(true);
    expect(showLanguageBadge({ ...t, languageConfidence: 0.5 })).toBe(false);
    expect(showLanguageBadge({ ...t, original: '' })).toBe(false);
    expect(showLanguageBadge(null)).toBe(false);
  });

  it('puts audio before photos', () => {
    expect(reportMedia(audio, [image(1)]).map(m => m.kind)).toEqual(['audio', 'image']);
    expect(reportMedia(null, [image(1)])).toHaveLength(1);
  });
});
