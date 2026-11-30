import { CURRENT_NOTICES, newWriteContext, startReport, uploadMedia } from '@domain';
import { fixedClock, memoryStore, sequentialIds } from '@domain/test-utils';
import { AppError } from '@lib/errors';
import { createLogger } from '@lib/logger';

import { createMockServices, E2E_OTP, MockRuntime, seededRandom } from './index';

import type { LocalMedia } from '@domain';

const silent = createLogger({ level: 'error', sinks: [] });

function setup(profile: 'test' | 'e2e' = 'test') {
  const clock = fixedClock();
  const ids = sequentialIds();
  const store = memoryStore();
  const services = createMockServices({
    profile,
    store,
    clock,
    ids,
    logger: silent,
    auditContext: { platform: 'ios', appVersion: '0.0.0' },
  });
  return { services, clock, ids, store };
}

const media: LocalMedia = {
  mediaId: '99999999-0000-4000-8000-000000000001',
  kind: 'video',
  uri: 'file:///cache/v.mp4',
  mimeType: 'video/mp4',
  sizeBytes: 7 * 1024 * 1024,
  durationMs: 15_000,
};
const place = { point: { lat: 28.63, lng: 77.21, accuracyM: 9 }, ward: 'Ward 14' };

describe('MockRuntime', () => {
  it('fails every call while offline and recovers', async () => {
    const rt = new MockRuntime('test', silent);
    const listener = jest.fn();
    rt.subscribe(listener);
    rt.setOffline(true);
    await expect(rt.call('x', () => 1)).rejects.toMatchObject({ code: 'OFFLINE' });
    rt.setOffline(false);
    await expect(rt.call('x', () => 1)).resolves.toBe(1);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('injects transient failures at the configured rate, except for non-failable calls', async () => {
    const rt = new MockRuntime('test', silent);
    rt.setFailureRate(1);
    await expect(rt.call('x', () => 1)).rejects.toMatchObject({
      code: 'UPSTREAM_UNAVAILABLE',
    });
    await expect(rt.call('x', () => 1, { failable: false })).resolves.toBe(1);
    rt.setFailureRate(5);
    expect(rt.failureRate()).toBe(1);
  });

  it('is deterministic in the e2e profile', () => {
    const a = seededRandom(42);
    const b = seededRandom(42);
    expect([a(), a()]).toEqual([b(), b()]);
    expect(new MockRuntime('e2e', silent).latencyMs()).toBe(60);
  });
});

describe('mock auth', () => {
  it('signs in with the issued code and keeps the session', async () => {
    const { services, ids } = setup();
    const ctx = newWriteContext(ids);
    const otp = await services.auth.requestOtp('98765 43210', ctx);
    expect(otp.codeLength).toBe(6);
    const code = services.auth.devCode?.(otp.session) ?? '';
    await expect(
      services.auth.verifyOtp(
        {
          phone: '+919876543210',
          session: otp.session,
          code: '000000' === code ? '111111' : '000000',
        },
        ctx,
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    const session = await services.auth.verifyOtp(
      { phone: '9876543210', session: otp.session, code },
      ctx,
    );
    expect(session.profile.phoneMasked).toBe('+91 ••••• •3210');
    await expect(services.auth.getSession()).resolves.toEqual(session);
    await services.auth.signOut();
    await expect(services.auth.getSession()).resolves.toBeNull();
  });

  it('rate-limits resends and rejects non-Indian numbers', async () => {
    const { services, ids, clock } = setup();
    await services.auth.requestOtp('9876543210', newWriteContext(ids));
    await expect(
      services.auth.requestOtp('9876543210', newWriteContext(ids)),
    ).rejects.toMatchObject({
      code: 'RATE_LIMITED',
    });
    clock.advance(31_000);
    await expect(
      services.auth.requestOtp('9876543210', newWriteContext(ids)),
    ).resolves.toBeDefined();
    await expect(
      services.auth.requestOtp('+1 415 555 0100', newWriteContext(ids)),
    ).rejects.toThrow();
  });

  it('expires codes and locks after too many attempts', async () => {
    const { services, ids, clock } = setup();
    const otp = await services.auth.requestOtp('9876543210', newWriteContext(ids));
    for (let i = 0; i < 5; i++) {
      await expect(
        services.auth.verifyOtp(
          { phone: '9876543210', session: otp.session, code: 'x1' },
          newWriteContext(ids),
        ),
      ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    }
    await expect(
      services.auth.verifyOtp(
        { phone: '9876543210', session: otp.session, code: 'x1' },
        newWriteContext(ids),
      ),
    ).rejects.toMatchObject({ code: 'RATE_LIMITED' });
    clock.advance(6 * 60_000);
    await expect(
      services.auth.verifyOtp(
        { phone: '9876543210', session: otp.session, code: 'x1' },
        newWriteContext(ids),
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  it('always sends the fixed code in the e2e profile', async () => {
    const { services, ids } = setup('e2e');
    const otp = await services.auth.requestOtp('9876543210', newWriteContext(ids));
    expect(services.auth.devCode?.(otp.session)).toBe(E2E_OTP);
  });
});

describe('mock consent and account', () => {
  it('records consent decisions idempotently', async () => {
    const { services, ids } = setup();
    const ctx = newWriteContext(ids);
    const decisions = CURRENT_NOTICES.map(n => ({
      purpose: n.purpose,
      noticeVersion: n.version,
      granted: true,
    }));
    await services.consent.record({ decisions }, ctx);
    await services.consent.record({ decisions }, ctx);
    expect(await services.consent.getRecords()).toHaveLength(5);
    expect(await services.consent.getNotices()).toHaveLength(5);
  });

  it('needs a session for the profile and reuses an open data request', async () => {
    const { services, ids } = setup();
    await expect(services.account.getProfile()).rejects.toBeInstanceOf(AppError);
    const otp = await services.auth.requestOtp('9876543210', newWriteContext(ids));
    await services.auth.verifyOtp(
      {
        phone: '9876543210',
        session: otp.session,
        code: services.auth.devCode?.(otp.session) ?? '',
      },
      newWriteContext(ids),
    );
    const updated = await services.account.updateProfile(
      { name: 'Asha' },
      newWriteContext(ids),
    );
    expect(updated.name).toBe('Asha');
    expect((await services.auth.getSession())?.profile.name).toBe('Asha');
    const first = await services.account.requestData('export', newWriteContext(ids));
    const again = await services.account.requestData('export', newWriteContext(ids));
    expect(again.id).toBe(first.id);
    expect(await services.account.listDataRequests()).toHaveLength(1);
  });
});

describe('mock complaints', () => {
  it('is seeded with realistic complaints, filtered and paginated', async () => {
    const { services } = setup();
    const all = await services.complaints.list({ filter: 'all', limit: 3 });
    expect(all.items).toHaveLength(3);
    expect(all.nextCursor).toBe('3');
    const rest = await services.complaints.list({
      filter: 'all',
      cursor: all.nextCursor ?? undefined,
      limit: 3,
    });
    expect(rest.nextCursor).toBeNull();
    const active = await services.complaints.list({ filter: 'active' });
    expect(active.items.every(c => c.status !== 'CLOSED')).toBe(true);
    const resolved = await services.complaints.list({ filter: 'resolved' });
    expect(resolved.items.map(c => c.status)).toEqual(['CLOSED']);
    await expect(services.complaints.get('nope')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    expect(await services.complaints.listDepartments()).not.toHaveLength(0);
  });

  it('runs the full lifecycle: upload → draft → edit → submit → filed → escalate', async () => {
    const { services, ids, clock } = setup();
    const created = await startReport(
      {
        uploader: services.media,
        files: services.mediaFiles,
        ids,
        complaints: services.complaints,
        audit: services.audit,
      },
      { media: [media], place, capturedAt: clock.now().toISOString() },
    );
    // Zero drafting time in the test profile: the draft is ready immediately.
    expect(created.status).toBe('DRAFT_READY');
    const draft = created.draft;
    if (!draft) throw new Error('no draft');
    expect(draft.place.ward).toBe('Ward 14');

    const edited = await services.complaints.updateDraft(
      created.id,
      { expectedVersion: draft.version, changes: { title: 'A clearer title here' } },
      newWriteContext(ids),
    );
    expect(edited.draft?.editedFields).toEqual(['title']);
    await expect(
      services.complaints.updateDraft(
        created.id,
        { expectedVersion: draft.version, changes: { title: 'Stale edit title' } },
        newWriteContext(ids),
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' });

    const submitted = await services.complaints.submit(
      created.id,
      { draftVersion: edited.draft?.version ?? 0 },
      newWriteContext(ids),
    );
    expect(submitted.status).toBe('SUBMITTED');
    expect(submitted.slaDueAt).not.toBeNull();
    clock.advance(10_000);
    const filed = await services.complaints.get(created.id);
    expect(filed.status).toBe('FILED');
    expect(filed.filing?.reference).toMatch(/2026/);

    const asked = await services.complaints.askUpdate(
      created.id,
      { text: 'Any update?' },
      newWriteContext(ids),
    );
    expect(asked.status).toBe('FILED');
    const escalated = await services.complaints.escalate(
      created.id,
      { reason: 'Still dark' },
      newWriteContext(ids),
    );
    expect(escalated.status).toBe('ESCALATED');
    await expect(
      services.complaints.submit(
        created.id,
        { draftVersion: escalated.draft?.version ?? 0 },
        newWriteContext(ids),
      ),
    ).rejects.toMatchObject({ code: 'ILLEGAL_TRANSITION' });
    expect(services.audit.pending().map(e => e.type)).toEqual(['complaint.created']);
  });

  it('returns the first result when a write is retried with the same key', async () => {
    const { services, ids } = setup();
    const id = '5eed0001-0000-4000-8000-000000000002';
    const ctx = newWriteContext(ids);
    const a = await services.complaints.escalate(id, {}, ctx);
    const b = await services.complaints.escalate(id, {}, ctx);
    expect(b).toEqual(a);
    expect(b.timeline.filter(e => e.status === 'ESCALATED')).toHaveLength(1);
  });

  it('rejects complaints whose media was never uploaded', async () => {
    const { services, ids } = setup();
    await expect(
      services.complaints.create(
        { mediaIds: [media.mediaId], place, capturedAt: '2026-11-28T09:30:00.000Z' },
        newWriteContext(ids),
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  it('re-drafts with voice details and confirms or reopens a resolution', async () => {
    const { services, ids, clock } = setup();
    const audio: LocalMedia = {
      ...media,
      mediaId: '99999999-0000-4000-8000-000000000002',
      kind: 'audio',
      mimeType: 'audio/mp4',
    };
    const created = await startReport(
      {
        uploader: services.media,
        files: services.mediaFiles,
        ids,
        complaints: services.complaints,
        audit: services.audit,
      },
      { media: [media], place, capturedAt: clock.now().toISOString() },
    );
    await uploadMedia(
      { uploader: services.media, files: services.mediaFiles, ids },
      audio,
      'corr',
    );
    const redrafted = await services.complaints.addDetails(
      created.id,
      { expectedVersion: created.draft?.version ?? 0, audioMediaId: audio.mediaId },
      newWriteContext(ids),
    );
    expect(redrafted.status).toBe('DRAFT_READY');
    expect(redrafted.draft?.description).toMatch(/citizen added/);

    const resolvedId = '5eed0001-0000-4000-8000-000000000004';
    const reopened = await services.complaints.confirmResolution(
      resolvedId,
      { resolved: false },
      newWriteContext(ids),
    );
    expect(reopened.status).toBe('ESCALATED');
    await expect(
      services.complaints.confirmResolution(
        resolvedId,
        { resolved: true, videoMediaId: media.mediaId },
        newWriteContext(ids),
      ),
    ).rejects.toBeInstanceOf(AppError);
  });

  it('persists the backend across restarts', async () => {
    const { services, ids, store, clock } = setup();
    await services.complaints.escalate(
      '5eed0001-0000-4000-8000-000000000002',
      {},
      newWriteContext(ids),
    );
    const again = createMockServices({
      profile: 'test',
      store,
      clock,
      ids,
      logger: silent,
      auditContext: { platform: 'ios', appVersion: '0' },
    });
    expect(
      (await again.complaints.get('5eed0001-0000-4000-8000-000000000002')).status,
    ).toBe('ESCALATED');
  });

  it('streams a scripted transcript and stops cleanly', async () => {
    jest.useFakeTimers();
    const { services } = setup('e2e');
    const partials: string[] = [];
    const session = services.speech.start({
      onPartial: t => partials.push(t.english),
      onError: jest.fn(),
    });
    jest.advanceTimersByTime(320);
    session.pause();
    jest.advanceTimersByTime(1000);
    expect(partials).toHaveLength(2);
    session.resume();
    jest.advanceTimersByTime(160);
    const final = await session.stop();
    expect(final.final).toBe(true);
    expect(final.language).toBe('hi');
    session.cancel();
    jest.useRealTimers();
  });

  it('gives a place near the seeded ward', async () => {
    const { services } = setup();
    const p = await services.location.getCurrentPlace({ timeoutMs: 1000 });
    expect(p.ward).toMatch(/Ward 14/);
    expect(await services.mediaFiles.sha256('file:///a')).toMatch(/^[a-f0-9]{64}$/);
  });
});
