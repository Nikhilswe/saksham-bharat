import {
  CompleteUploadRequest,
  CreateUploadRequest,
  planParts,
} from '@saksham/contracts';

import { AppError } from '@lib/errors';

import type { MockBackend } from './backend';
import type { IdempotencyCache, MockRuntime } from './runtime';
import type {
  Clock,
  LocalMedia,
  MediaFileService,
  MediaUploader,
  UploadPartTarget,
  WriteContext,
} from '@domain';
import type { CreateUploadResponse } from '@saksham/contracts';

/** 5 MiB: S3's minimum multipart part size. */
export const PART_SIZE = 5 * 1024 * 1024;
/** Simulated uplink for part uploads (≈ 4G in a busy area). */
const BYTES_PER_MS = 600;

interface UploadSession {
  mediaId: string;
  sizeBytes: number;
  parts: Set<number>;
}

/**
 * Pre-signed multipart upload, as the backend will offer it: `createUpload` returns
 * one URL per 5 MiB part; `completeUpload` checks every part's ETag is present.
 */
export class MockMediaUploader implements MediaUploader {
  private readonly sessions = new Map<string, UploadSession>();

  constructor(
    private readonly rt: MockRuntime,
    private readonly db: MockBackend,
    private readonly idem: IdempotencyCache,
    private readonly clock: Clock,
  ) {}

  createUpload(
    req: CreateUploadRequest,
    ctx: WriteContext,
  ): Promise<CreateUploadResponse> {
    return this.idem.run(`media.create:${ctx.idempotencyKey}`, () =>
      this.rt.call('media.createUpload', () => {
        const body = CreateUploadRequest.parse(req);
        const uploadId = `upl-${body.mediaId}`;
        this.sessions.set(uploadId, {
          mediaId: body.mediaId,
          sizeBytes: body.sizeBytes,
          parts: new Set(),
        });
        return {
          mediaId: body.mediaId,
          uploadId,
          partSizeBytes: PART_SIZE,
          parts: planParts(body.sizeBytes, PART_SIZE).map(p => ({
            partNumber: p.partNumber,
            url: `https://uploads.mock.invalid/${body.mediaId}/${p.partNumber}?X-Amz-Signature=mock`,
          })),
          expiresAt: new Date(this.clock.now().getTime() + 60 * 60_000).toISOString(),
        };
      }),
    );
  }

  async uploadPart(
    file: LocalMedia,
    part: UploadPartTarget,
    signal?: AbortSignal,
  ): Promise<{ etag: string }> {
    const ms =
      this.rt.settings.latency[1] === 0
        ? 0
        : Math.min(2500, (part.end - part.start) / BYTES_PER_MS);
    if (ms > 0) {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, ms);
        signal?.addEventListener('abort', () => {
          clearTimeout(timer);
          reject(new AppError('CANCELLED'));
        });
      });
    }
    return this.rt.call('media.uploadPart', () => {
      const session = this.sessions.get(`upl-${file.mediaId}`);
      if (!session) throw new AppError('NOT_FOUND', { message: 'Unknown upload' });
      session.parts.add(part.partNumber);
      return { etag: `"etag-${file.mediaId.slice(0, 8)}-${part.partNumber}"` };
    });
  }

  completeUpload(
    mediaId: string,
    req: CompleteUploadRequest,
    ctx: WriteContext,
  ): Promise<void> {
    return this.idem.run(`media.complete:${ctx.idempotencyKey}`, () =>
      this.rt.call('media.completeUpload', () => {
        const body = CompleteUploadRequest.parse(req);
        const session = this.sessions.get(body.uploadId);
        const expected = session ? planParts(session.sizeBytes, PART_SIZE).length : -1;
        if (session?.mediaId !== mediaId || body.parts.length !== expected) {
          throw new AppError('VALIDATION_FAILED', {
            fieldErrors: { parts: ['Missing parts'] },
          });
        }
        this.db.uploaded.add(mediaId);
        this.db.save();
      }),
    );
  }
}

/** Deterministic stand-in for hashing and sizing files (no file-system library in Phase 1). */
export class MockMediaFiles implements MediaFileService {
  sha256(uri: string): Promise<string> {
    let h1 = 0x811c9dc5;
    let h2 = 0x01000193;
    for (let i = 0; i < uri.length; i++) {
      h1 = Math.imul(h1 ^ uri.charCodeAt(i), 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ uri.charCodeAt(uri.length - 1 - i), 0x01000193) >>> 0;
    }
    const block = h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
    return Promise.resolve(block.repeat(4));
  }

  sizeBytes(): Promise<number> {
    return Promise.resolve(240_000);
  }
}
