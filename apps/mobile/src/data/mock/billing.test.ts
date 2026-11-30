import { CheckoutResult, PlansView } from '@saksham/contracts';

import { newWriteContext, startReport } from '@domain';
import { fixedClock, memoryStore, sequentialIds } from '@domain/test-utils';
import { createLogger } from '@lib/logger';

import { createMockServices } from './index';

import type { LocalMedia } from '@domain';

function setup() {
  const clock = fixedClock();
  const ids = sequentialIds();
  const store = memoryStore();
  const services = createMockServices({
    profile: 'test',
    store,
    clock,
    ids,
    logger: createLogger({ level: 'error', sinks: [] }),
    auditContext: { platform: 'ios', appVersion: '0.0.0' },
  });
  return { services, clock, ids, store };
}

const media = (n: number): LocalMedia => ({
  mediaId: `88888888-0000-4000-8000-00000000000${n}`,
  kind: 'image',
  uri: `file:///cache/${n}.jpg`,
  mimeType: 'image/jpeg',
  sizeBytes: 100_000,
});
const place = { point: { lat: 28.63, lng: 77.21, accuracyM: 9 } };

describe('mock billing', () => {
  it('returns the contract shape: the free plan, this month’s usage and the offers', async () => {
    const { services } = setup();
    const view = PlansView.parse(await services.billing.getPlans());
    expect(view.current).toEqual({
      plan: 'free',
      validUntil: null,
      monthlyComplaints: 5,
      // Four seeded reports were created this month.
      usedThisMonth: 4,
    });
    expect(view.offers.map(o => o.plan)).toEqual(['free', 'plus', 'society', 'business']);
  });

  it('blocks a new report with QUOTA_EXCEEDED once the month is used up', async () => {
    const { services, ids, clock } = setup();
    const report = (n: number) =>
      startReport(
        {
          uploader: services.media,
          files: services.mediaFiles,
          ids,
          complaints: services.complaints,
          audit: services.audit,
        },
        { media: [media(n)], place, capturedAt: clock.now().toISOString() },
      );
    await report(1);
    await expect(report(2)).rejects.toMatchObject({ code: 'QUOTA_EXCEEDED' });
  });

  it('approves a checkout at once, idempotently, and lifts the allowance', async () => {
    const { services, ids } = setup();
    const ctx = newWriteContext(ids);
    const first = CheckoutResult.parse(
      await services.billing.checkout({ plan: 'plus' }, ctx),
    );
    const again = await services.billing.checkout({ plan: 'plus' }, ctx);
    expect(again).toEqual(first);
    expect(first).toMatchObject({
      status: 'approved',
      subscription: {
        plan: 'plus',
        monthlyComplaints: 30,
        validUntil: '2026-12-28T09:30:00.000Z',
      },
    });
    expect((await services.billing.getPlans()).current.plan).toBe('plus');
  });

  it('rejects checkout for the free plan', async () => {
    const { services, ids } = setup();
    await expect(
      services.billing.checkout({ plan: 'free' } as never, newWriteContext(ids)),
    ).rejects.toThrow();
  });

  it('behaves like a real provider in pending mode: a link now, the plan on the next fetch', async () => {
    const { services, ids } = setup();
    services.billing.mode = 'pending';
    const result = CheckoutResult.parse(
      await services.billing.checkout({ plan: 'society' }, newWriteContext(ids)),
    );
    expect(result.status).toBe('pending');
    expect((await services.billing.getPlans()).current.plan).toBe('society');
  });

  it('falls back to free when a paid plan lapses, and resets with the mocks', async () => {
    const { services, ids, clock } = setup();
    await services.billing.checkout({ plan: 'plus' }, newWriteContext(ids));
    clock.advance(31 * 24 * 60 * 60 * 1000);
    expect((await services.billing.getPlans()).current).toMatchObject({
      plan: 'free',
      validUntil: null,
    });
    await services.billing.checkout({ plan: 'business' }, newWriteContext(ids));
    services.mock.reset();
    expect((await services.billing.getPlans()).current.plan).toBe('free');
  });
});
