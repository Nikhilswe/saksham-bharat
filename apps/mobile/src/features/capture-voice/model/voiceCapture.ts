import { MEDIA_LIMITS } from '@saksham/contracts';

import type { LocalMedia, PartialTranscript } from '@domain';

export const MAX_IMAGES = MEDIA_LIMITS.image.maxPerReport;

/**
 * Voice capture phases. "Done speaking" pauses rather than stops, so "Speak again"
 * continues the same recording; the file is finalised only when the citizen moves on.
 */
export type VoicePhase = 'idle' | 'listening' | 'paused' | 'done';

export function remainingImages(images: readonly LocalMedia[]): number {
  return Math.max(0, MAX_IMAGES - images.length);
}

/** Adds picked photos, keeping at most five and ignoring duplicates. */
export function addImages(
  images: readonly LocalMedia[],
  incoming: readonly LocalMedia[],
): LocalMedia[] {
  const seen = new Set(images.map(i => i.uri));
  const fresh = incoming.filter(i => i.kind === 'image' && !seen.has(i.uri));
  return [...images, ...fresh].slice(0, MAX_IMAGES);
}

export function removeImage(
  images: readonly LocalMedia[],
  mediaId: string,
): LocalMedia[] {
  return images.filter(i => i.mediaId !== mediaId);
}

/** A report needs something to go on: speech, or at least one photo. Details need speech. */
export function canContinue(args: {
  purpose: 'report' | 'addDetails';
  spoke: boolean;
  images: number;
}): boolean {
  return args.purpose === 'addDetails' ? args.spoke : args.spoke || args.images > 0;
}

/** Show the detected-language badge once the recogniser is reasonably sure. */
export const LANGUAGE_BADGE_CONFIDENCE = 0.7;

export function showLanguageBadge(t: PartialTranscript | null): boolean {
  return (
    !!t && t.languageConfidence >= LANGUAGE_BADGE_CONFIDENCE && t.original.length > 0
  );
}

/** Audio first, then photos (contract: ≤ 6 media per report). */
export function reportMedia(
  audio: LocalMedia | null,
  images: readonly LocalMedia[],
): LocalMedia[] {
  return [...(audio ? [audio] : []), ...images];
}
