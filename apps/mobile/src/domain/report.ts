import {
  CORRELATION_ID_HEADER,
  CreateComplaintRequest,
  CreateUploadRequest,
  IDEMPOTENCY_KEY_HEADER,
  MEDIA_LIMITS,
  planParts,
} from '@saksham/contracts';

import type { AuditQueue } from './audit';
import type {
  ComplaintRepository,
  IdGenerator,
  LocalMedia,
  MediaFileService,
  MediaUploader,
  WriteContext,
} from './ports';
import type { Complaint, LanguageCode, Place } from '@saksham/contracts';

/** A fresh context for one user action. Reuse it for that action's retries. */
export function newWriteContext(ids: IdGenerator, correlationId?: string): WriteContext {
  return { idempotencyKey: ids.uuid(), correlationId: correlationId ?? ids.uuid() };
}

/** The headers every write request carries (contracts/common.ts). */
export function writeHeaders(ctx: WriteContext): Record<string, string> {
  return {
    [IDEMPOTENCY_KEY_HEADER]: ctx.idempotencyKey,
    [CORRELATION_ID_HEADER]: ctx.correlationId,
  };
}

/** Thrown before upload when a capture breaks the brief's limits. */
export class MediaLimitError extends Error {
  constructor(readonly reason: 'tooManyImages' | 'noMedia' | 'tooManyMedia') {
    super(`Media limit: ${reason}`);
    this.name = 'MediaLimitError';
  }
}

/** Max media per report (contracts: `mediaIds` ≤ 6 = 1 video or audio + 5 images). */
export const MAX_MEDIA_PER_REPORT = 6;

export function assertMediaLimits(media: readonly LocalMedia[]): void {
  if (media.length === 0) throw new MediaLimitError('noMedia');
  if (media.length > MAX_MEDIA_PER_REPORT) throw new MediaLimitError('tooManyMedia');
  const images = media.filter(m => m.kind === 'image').length;
  if (images > MEDIA_LIMITS.image.maxPerReport)
    throw new MediaLimitError('tooManyImages');
}

export interface UploadDeps {
  uploader: MediaUploader;
  files: MediaFileService;
  ids: IdGenerator;
}

/** Retries per part before giving up; parts are idempotent PUTs. */
export const PART_RETRIES = 2;

/**
 * Pre-signed multipart upload (contracts/media.ts): create → PUT each part → complete.
 * `onBytes` reports bytes confirmed so far. Each file gets its own idempotency key.
 */
export async function uploadMedia(
  deps: UploadDeps,
  file: LocalMedia,
  correlationId: string,
  options: { onBytes?: (bytes: number) => void; signal?: AbortSignal } = {},
): Promise<string> {
  const ctx = newWriteContext(deps.ids, correlationId);
  const request = CreateUploadRequest.parse({
    mediaId: file.mediaId,
    kind: file.kind,
    mimeType: file.mimeType,
    sizeBytes: file.sizeBytes,
    durationMs: file.durationMs,
    sha256: await deps.files.sha256(file.uri),
  });
  const created = await deps.uploader.createUpload(request, ctx);
  const plan = planParts(file.sizeBytes, created.partSizeBytes);
  const etags: { partNumber: number; etag: string }[] = [];
  let confirmed = 0;
  for (const range of plan) {
    const target = created.parts.find(p => p.partNumber === range.partNumber);
    if (!target) throw new Error(`Missing pre-signed URL for part ${range.partNumber}`);
    let attempt = 0;
    for (;;) {
      options.signal?.throwIfAborted();
      try {
        const { etag } = await deps.uploader.uploadPart(
          file,
          { url: target.url, ...range },
          options.signal,
        );
        etags.push({ partNumber: range.partNumber, etag });
        break;
      } catch (error) {
        if (attempt >= PART_RETRIES || options.signal?.aborted) throw error;
        attempt += 1;
      }
    }
    confirmed += range.end - range.start;
    options.onBytes?.(confirmed);
  }
  // A separate write: its own Idempotency-Key (the API rejects one key reused for a different
  // request), the same correlation ID so both calls trace as one action.
  await deps.uploader.completeUpload(
    file.mediaId,
    { uploadId: created.uploadId, parts: etags },
    newWriteContext(deps.ids, ctx.correlationId),
  );
  return file.mediaId;
}

/** Uploads several files in order; `onProgress` is 0–1 across all bytes. */
export async function uploadAll(
  deps: UploadDeps,
  media: readonly LocalMedia[],
  correlationId: string,
  options: { onProgress?: (fraction: number) => void; signal?: AbortSignal } = {},
): Promise<string[]> {
  const total = media.reduce((sum, m) => sum + m.sizeBytes, 0);
  let done = 0;
  const ids: string[] = [];
  for (const file of media) {
    ids.push(
      await uploadMedia(deps, file, correlationId, {
        signal: options.signal,
        onBytes: bytes => options.onProgress?.(total ? (done + bytes) / total : 1),
      }),
    );
    done += file.sizeBytes;
  }
  options.onProgress?.(1);
  return ids;
}

export interface CapturedReport {
  media: LocalMedia[];
  place: Place;
  capturedAt: string;
  spokenLanguageHint?: LanguageCode;
}

export interface ReportDeps extends UploadDeps {
  complaints: ComplaintRepository;
  audit: Pick<AuditQueue, 'record'>;
}

export type ReportPhase = 'uploading' | 'creating';

/**
 * Video/voice → draft: upload every file, then start the drafting pipeline.
 * One correlation ID ties the uploads, the create call and the audit event together.
 */
export async function startReport(
  deps: ReportDeps,
  report: CapturedReport,
  options: {
    onProgress?: (phase: ReportPhase, fraction: number) => void;
    signal?: AbortSignal;
    screen?: string;
  } = {},
): Promise<Complaint> {
  assertMediaLimits(report.media);
  const correlationId = deps.ids.uuid();
  const mediaIds = await uploadAll(deps, report.media, correlationId, {
    signal: options.signal,
    onProgress: f => options.onProgress?.('uploading', f),
  });
  options.onProgress?.('creating', 0);
  const request = CreateComplaintRequest.parse({
    mediaIds,
    place: report.place,
    capturedAt: report.capturedAt,
    spokenLanguageHint: report.spokenLanguageHint,
  });
  const complaint = await deps.complaints.create(
    request,
    newWriteContext(deps.ids, correlationId),
  );
  deps.audit.record({
    type: 'complaint.created',
    subject: { kind: 'complaint', id: complaint.id },
    correlationId,
    metadata: {
      mediaCount: mediaIds.length,
      kinds: [...new Set(report.media.map(m => m.kind))].join(','),
    },
    screen: options.screen,
  });
  options.onProgress?.('creating', 1);
  return complaint;
}
