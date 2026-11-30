import { MEDIA_LIMITS } from '@saksham/contracts';
import {
  launchCamera,
  launchImageLibrary,
  type Asset,
  type ImagePickerResponse,
} from 'react-native-image-picker';

import { AppError } from '../errors';

import type { IdGenerator, LocalMedia } from '@domain';

/**
 * Photo and video picking (ADR 0006). Images are resized on device to ≤1600 px at
 * JPEG quality 0.8, which is the compression step before upload; gallery videos are
 * capped at 60 s and re-encoded at medium quality.
 */
const IMAGE_OPTIONS = { maxWidth: 1600, maxHeight: 1600, quality: 0.8 as const };

function toLocalMedia(asset: Asset, ids: IdGenerator): LocalMedia | null {
  if (!asset.uri) return null;
  const isVideo = asset.type?.startsWith('video/') ?? false;
  return {
    mediaId: ids.uuid(),
    kind: isVideo ? 'video' : 'image',
    uri: asset.uri,
    mimeType: asset.type ?? (isVideo ? 'video/mp4' : 'image/jpeg'),
    sizeBytes: asset.fileSize ?? 1,
    durationMs: isVideo && asset.duration ? Math.round(asset.duration * 1000) : undefined,
  };
}

function unwrap(response: ImagePickerResponse, ids: IdGenerator): LocalMedia[] {
  if (response.didCancel) return [];
  if (response.errorCode === 'permission') throw new AppError('PERMISSION_DENIED');
  if (response.errorCode === 'camera_unavailable')
    throw new AppError('DEVICE_UNAVAILABLE');
  if (response.errorCode) {
    throw new AppError('UNKNOWN', {
      message: response.errorMessage ?? response.errorCode,
    });
  }
  return (response.assets ?? [])
    .map(a => toLocalMedia(a, ids))
    .filter((m): m is LocalMedia => m !== null);
}

/** Pick up to `limit` photos from the gallery. */
export async function pickImages(ids: IdGenerator, limit: number): Promise<LocalMedia[]> {
  if (limit <= 0) return [];
  const response = await launchImageLibrary({
    mediaType: 'photo',
    selectionLimit: limit,
    ...IMAGE_OPTIONS,
  });
  return unwrap(response, ids).slice(0, limit);
}

/** Take one photo with the system camera. */
export async function takePhoto(ids: IdGenerator): Promise<LocalMedia | null> {
  const response = await launchCamera({
    mediaType: 'photo',
    saveToPhotos: false,
    ...IMAGE_OPTIONS,
  });
  return unwrap(response, ids)[0] ?? null;
}

/** Home's "Upload": one video, or up to 5 photos. */
export async function pickReportMedia(ids: IdGenerator): Promise<LocalMedia[]> {
  const response = await launchImageLibrary({
    mediaType: 'mixed',
    selectionLimit: MEDIA_LIMITS.image.maxPerReport,
    videoQuality: 'medium',
    formatAsMp4: true,
    ...IMAGE_OPTIONS,
  });
  const media = unwrap(response, ids);
  const video = media.find(m => m.kind === 'video');
  if (video) {
    if ((video.durationMs ?? 0) > MEDIA_LIMITS.video.maxDurationMs) {
      throw new AppError('VALIDATION_FAILED', { message: 'Video longer than 60 s' });
    }
    return [video];
  }
  return media.slice(0, MEDIA_LIMITS.image.maxPerReport);
}
