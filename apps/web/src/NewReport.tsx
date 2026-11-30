import { useEffect, useState } from 'react';
import {
  CreateUploadRequest,
  MEDIA_LIMITS,
  planParts,
  type ConsentState,
} from '@saksham/contracts';
import { ApiError } from './api/client';
import type { SakshamApi } from './api/saksham';

const purposes = {
  media_processing: 'Process the media I provide to prepare a complaint.',
  location: 'Use the report location to find the responsible department.',
  portal_sharing:
    'Share my approved complaint and relevant evidence with the responsible authority.',
  notifications: 'Send me updates about my complaint.',
  model_improvement: 'Use de-identified reports to improve Saksham’s models.',
};

async function uploadPhoto(api: SakshamApi, file: File) {
  if (!file.size || file.size > MEDIA_LIMITS.image.maxBytes)
    throw new Error('Choose a photo up to 10 MB.');
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  const sha256 = Array.from(new Uint8Array(digest), byte =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  const request = CreateUploadRequest.safeParse({
    mediaId: crypto.randomUUID(),
    kind: 'image',
    mimeType: file.type,
    sizeBytes: file.size,
    sha256,
  });
  if (!request.success) throw new Error('Choose a JPEG, PNG, HEIC, or WebP photo.');
  const plan = await api.beginUpload(request.data);
  const urls = new Map(plan.parts.map(part => [part.partNumber, part.url]));
  const parts = [];
  for (const { partNumber, start, end } of planParts(file.size, plan.partSizeBytes)) {
    const signed = urls.get(partNumber);
    if (!signed) throw new Error('The upload plan is incomplete.');
    const url = new URL(signed);
    const destination =
      import.meta.env.DEV && url.host === 's3:8333'
        ? `/local-media${url.pathname}${url.search}`
        : signed;
    const response = await fetch(destination, {
      method: 'PUT',
      body: file.slice(start, end),
      credentials: 'omit',
    });
    const etag = response.headers.get('etag');
    if (!response.ok || !etag)
      throw new Error('Could not upload the photo. Please try again.');
    parts.push({ partNumber, etag });
  }
  await api.finishUpload(plan.mediaId, { uploadId: plan.uploadId, parts });
  return plan.mediaId;
}

function locate(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation)
      return reject(new Error('Location is unavailable in this browser.'));
    navigator.geolocation.getCurrentPosition(
      resolve,
      () => reject(new Error('Allow location access to place your report.')),
      { timeout: 15000 },
    );
  });
}

export function NewReport({
  api,
  onBack,
  onCreated,
}: {
  api: SakshamApi;
  onBack: () => void;
  onCreated: (id: string) => void;
}) {
  const [consent, setConsent] = useState<ConsentState>();
  const [photo, setPhoto] = useState<File>();
  const [pending, setPending] = useState<{
    key: string;
    body: Parameters<SakshamApi['createComplaint']>[0];
  }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await task();
    } catch (cause) {
      setError(
        cause instanceof ApiError || cause instanceof Error
          ? cause.message
          : 'Please try again.',
      );
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void run(async () => setConsent(await api.consent()));
  }, [api]);

  return (
    <main className="shell">
      <button className="text-button" onClick={onBack} disabled={busy}>
        Back to reports
      </button>
      <h1>Report an issue</h1>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {busy && <p role="status">Working…</p>}
      {!consent && !busy && (
        <button onClick={() => void run(async () => setConsent(await api.consent()))}>
          Retry
        </button>
      )}
      {consent && !consent.complete && (
        <form
          onSubmit={event => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            void run(async () =>
              setConsent(
                await api.recordConsent({
                  decisions: consent.notices.map(notice => ({
                    purpose: notice.purpose,
                    noticeVersion: notice.version,
                    granted: form.has(notice.purpose),
                  })),
                }),
              ),
            );
          }}
        >
          <h2>Consent to report</h2>
          {consent.notices.map(notice => (
            <label key={notice.purpose}>
              <span>
                <input type="checkbox" name={notice.purpose} required={notice.required} />{' '}
                {purposes[notice.purpose]} {notice.required ? '(required)' : '(optional)'}
              </span>
            </label>
          ))}
          <button className="primary" disabled={busy}>
            Save consent
          </button>
        </form>
      )}
      {consent?.complete && (
        <form
          onSubmit={event => {
            event.preventDefault();
            if (!photo) return;
            void run(async () => {
              let request = pending;
              if (!request) {
                const location = await locate();
                const {
                  latitude: lat,
                  longitude: lng,
                  accuracy: accuracyM,
                } = location.coords;
                const mediaId = await uploadPhoto(api, photo);
                request = {
                  key: crypto.randomUUID(),
                  body: {
                    mediaIds: [mediaId],
                    place: { point: { lat, lng, accuracyM } },
                    capturedAt: new Date().toISOString(),
                  },
                };
                setPending(request);
              }
              onCreated((await api.createComplaint(request.body, request.key)).id);
            });
          }}
        >
          <label>
            Photo of the issue
            <input
              type="file"
              accept="image/jpeg,image/png,image/heic,image/webp"
              required
              disabled={busy}
              onChange={event => {
                setPhoto(event.target.files?.[0]);
                setPending(undefined);
              }}
            />
          </label>
          <p>
            Attach a photo up to 10 MB. We’ll ask for your location to route the report.
          </p>
          <button className="primary" disabled={!photo || busy}>
            Prepare draft
          </button>
        </form>
      )}
    </main>
  );
}
