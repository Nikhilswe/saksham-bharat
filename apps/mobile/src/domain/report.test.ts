import { CORRELATION_ID_HEADER, IDEMPOTENCY_KEY_HEADER } from '@saksham/contracts';

import {
  assertMediaLimits,
  MediaLimitError,
  newWriteContext,
  startReport,
  uploadAll,
  uploadMedia,
  writeHeaders,
} from './report';
import { sequentialIds } from './test-utils';

import type {
  ComplaintRepository,
  LocalMedia,
  MediaUploader,
  WriteContext,
} from './ports';
import type { Complaint } from '@saksham/contracts';

const MB = 1024 * 1024;
const video = (size = 12 * MB): LocalMedia => ({
  mediaId: '11111111-0000-4000-8000-000000000001',
  kind: 'video',
  uri: 'file:///cache/v.mp4',
  mimeType: 'video/mp4',
  sizeBytes: size,
  durationMs: 20_000,
});
const image = (n: number): LocalMedia => ({
  mediaId: `22222222-0000-4000-8000-00000000000${n}`,
  kind: 'image',
  uri: `file:///cache/${n}.jpg`,
  mimeType: 'image/jpeg',
  sizeBytes: 300_000,
});

function fakeUploader(failPartTimes = 0) {
  let failures = failPartTimes;
  const calls: string[] = [];
  const contexts: WriteContext[] = [];
  const uploader: MediaUploader = {
    createUpload: (req, ctx) => {
      calls.push('create');
      contexts.push(ctx);
      const count = Math.ceil(req.sizeBytes / (5 * MB));
      return Promise.resolve({
        mediaId: req.mediaId,
        uploadId: 'u1',
        partSizeBytes: 5 * MB,
        parts: Array.from({ length: count }, (_, i) => ({
          partNumber: i + 1,
          url: `https://s3.test/${i + 1}`,
        })),
        expiresAt: '2026-11-28T10:00:00.000Z',
      });
    },
    uploadPart: (_file, part) => {
      calls.push(`part${part.partNumber}`);
      if (failures > 0) {
        failures -= 1;
        return Promise.reject(new Error('network'));
      }
      return Promise.resolve({ etag: `e${part.partNumber}` });
    },
    completeUpload: (_id, req, ctx) => {
      calls.push(`complete:${req.parts.map(p => p.etag).join(',')}`);
      contexts.push(ctx);
      return Promise.resolve();
    },
  };
  return { uploader, calls, contexts };
}

const files = {
  sha256: () => Promise.resolve('a'.repeat(64)),
  sizeBytes: () => Promise.resolve(1),
};

describe('write context', () => {
  it('creates distinct keys and builds the contract headers', () => {
    const ids = sequentialIds();
    const ctx = newWriteContext(ids);
    expect(ctx.idempotencyKey).not.toBe(ctx.correlationId);
    expect(newWriteContext(ids, 'corr').correlationId).toBe('corr');
    expect(writeHeaders(ctx)).toEqual({
      [IDEMPOTENCY_KEY_HEADER]: ctx.idempotencyKey,
      [CORRELATION_ID_HEADER]: ctx.correlationId,
    });
  });
});

describe('media limits', () => {
  it('rejects empty, too many, and more than five images', () => {
    expect(() => {
      assertMediaLimits([]);
    }).toThrow(MediaLimitError);
    expect(() => {
      assertMediaLimits([1, 2, 3, 4, 5, 6].map(image));
    }).toThrow('tooManyImages');
    expect(() => {
      assertMediaLimits([video(), ...[1, 2, 3, 4, 5, 6].map(image)]);
    }).toThrow('tooManyMedia');
    expect(() => {
      assertMediaLimits([video(), ...[1, 2, 3, 4, 5].map(image)]);
    }).not.toThrow();
  });
});

describe('uploadMedia', () => {
  it('runs create → parts → complete with one correlation id', async () => {
    const { uploader, calls, contexts } = fakeUploader();
    const bytes: number[] = [];
    await uploadMedia({ uploader, files, ids: sequentialIds() }, video(), 'corr', {
      onBytes: b => bytes.push(b),
    });
    expect(calls).toEqual(['create', 'part1', 'part2', 'part3', 'complete:e1,e2,e3']);
    expect(bytes.at(-1)).toBe(12 * MB);
    expect(contexts.every(c => c.correlationId === 'corr')).toBe(true);
  });

  it('retries a failed part, then gives up after the retry budget', async () => {
    const ok = fakeUploader(2);
    await uploadMedia(
      { uploader: ok.uploader, files, ids: sequentialIds() },
      video(MB),
      'c',
    );
    expect(ok.calls.filter(c => c === 'part1')).toHaveLength(3);

    const bad = fakeUploader(3);
    await expect(
      uploadMedia(
        { uploader: bad.uploader, files, ids: sequentialIds() },
        video(MB),
        'c',
      ),
    ).rejects.toThrow('network');
  });

  it('stops when aborted', async () => {
    const { uploader } = fakeUploader();
    const controller = new AbortController();
    controller.abort();
    await expect(
      uploadMedia({ uploader, files, ids: sequentialIds() }, video(), 'c', {
        signal: controller.signal,
      }),
    ).rejects.toThrow();
  });

  it('fails if the server omits a part URL', async () => {
    const { uploader } = fakeUploader();
    const broken: MediaUploader = {
      ...uploader,
      createUpload: async (req, ctx) => ({
        ...(await uploader.createUpload(req, ctx)),
        parts: [{ partNumber: 9, url: 'https://x.test' }],
      }),
    };
    await expect(
      uploadMedia({ uploader: broken, files, ids: sequentialIds() }, video(MB), 'c'),
    ).rejects.toThrow('Missing pre-signed URL');
  });
});

describe('uploadAll and startReport', () => {
  it('reports overall progress across files', async () => {
    const { uploader } = fakeUploader();
    const progress: number[] = [];
    const ids = await uploadAll(
      { uploader, files, ids: sequentialIds() },
      [image(1), image(2)],
      'c',
      {
        onProgress: p => progress.push(p),
      },
    );
    expect(ids).toHaveLength(2);
    expect(progress).toEqual([0.5, 1, 1]);
  });

  it('uploads, creates the complaint and records an audit event', async () => {
    const { uploader } = fakeUploader();
    const created = { id: 'c1' } as Complaint;
    const create = jest
      .fn<Promise<Complaint>, Parameters<ComplaintRepository['create']>>()
      .mockResolvedValue(created);
    const record = jest.fn();
    const phases: string[] = [];
    const result = await startReport(
      {
        uploader,
        files,
        ids: sequentialIds(),
        complaints: { create } as unknown as ComplaintRepository,
        audit: { record },
      },
      {
        media: [video(MB), image(1)],
        place: { point: { lat: 28.6, lng: 77.2, accuracyM: 10 } },
        capturedAt: '2026-11-28T09:30:00.000Z',
        spokenLanguageHint: 'hi',
      },
      { onProgress: phase => phases.push(phase), screen: 'CaptureVideo' },
    );
    expect(result).toBe(created);
    const [request, ctx] = create.mock.calls[0] ?? [];
    expect(request?.mediaIds).toHaveLength(2);
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'complaint.created',
        correlationId: ctx?.correlationId,
        screen: 'CaptureVideo',
      }),
    );
    expect(phases.at(0)).toBe('uploading');
    expect(phases.at(-1)).toBe('creating');
  });
});
