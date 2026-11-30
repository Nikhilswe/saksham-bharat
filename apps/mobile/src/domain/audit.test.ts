import {
  AUDIT_QUEUE_LIMIT,
  AuditQueue,
  changedDraftFields,
  createAuditEvent,
  deepEqual,
  diffDraftFields,
  toClientAuditEvent,
} from './audit';
import { fixedClock, memoryStore, sequentialIds } from './test-utils';

import type { AuditSink } from './ports';
import type { EditableDraftFields } from '@saksham/contracts';

const draft: EditableDraftFields = {
  title: 'Streetlight not working',
  description: 'The light outside Block B has been off for a week.',
  category: 'streetlight',
  departmentId: 'ndmc-electrical',
  place: { point: { lat: 28.63, lng: 77.21, accuracyM: 10 }, ward: 'Ward 14' },
  priority: 'high',
};

const deps = () => ({
  clock: fixedClock(),
  ids: sequentialIds(),
  context: { platform: 'ios' as const, appVersion: '0.1.0' },
  actorId: () => 'user-1',
});

describe('deepEqual', () => {
  it('compares JSON-like values structurally, ignoring undefined keys', () => {
    expect(deepEqual({ a: 1, b: [1, 2] }, { b: [1, 2], a: 1 })).toBe(true);
    expect(deepEqual({ a: 1, c: undefined }, { a: 1 })).toBe(true);
    expect(deepEqual({ a: 1 }, { a: 2 })).toBe(false);
    expect(deepEqual([1], { 0: 1 })).toBe(false);
    expect(deepEqual(null, {})).toBe(false);
    expect(deepEqual({ a: 1 }, { a: 1, b: 2 })).toBe(false);
  });
});

describe('diffDraftFields', () => {
  it('returns only changed fields with before and after values', () => {
    const after = {
      ...draft,
      title: 'Streetlight broken near Block B',
      priority: 'urgent' as const,
    };
    expect(diffDraftFields(draft, after)).toEqual([
      { field: 'title', before: draft.title, after: after.title },
      { field: 'priority', before: 'high', after: 'urgent' },
    ]);
  });

  it('diffs nested place values and drops undefined keys', () => {
    const after = {
      ...draft,
      place: { ...draft.place, ward: 'Ward 15', address: undefined },
    };
    const [change] = diffDraftFields(draft, after);
    expect(change?.field).toBe('place');
    expect(change?.after).toEqual({
      point: { lat: 28.63, lng: 77.21, accuracyM: 10 },
      ward: 'Ward 15',
    });
  });

  it('is empty when nothing changed', () => {
    expect(diffDraftFields(draft, { ...draft })).toEqual([]);
    expect(changedDraftFields(draft, { ...draft })).toEqual({});
  });

  it('builds the partial for UpdateDraftRequest', () => {
    expect(changedDraftFields(draft, { ...draft, category: 'electricity' })).toEqual({
      category: 'electricity',
    });
  });
});

describe('createAuditEvent', () => {
  it('stamps id, time, actor and context, and adds the screen', () => {
    const event = createAuditEvent(deps(), {
      type: 'complaint.submitted',
      subject: { kind: 'complaint', id: 'c1' },
      correlationId: 'corr-1',
      screen: 'DraftReview',
    });
    expect(event).toMatchObject({
      id: '00000000-0000-4000-8000-000000000001',
      at: '2026-11-28T09:30:00.000Z',
      actorId: 'user-1',
      context: { platform: 'ios', appVersion: '0.1.0', screen: 'DraftReview' },
    });
  });
});

describe('AuditQueue', () => {
  const make = (sink: AuditSink) => {
    const store = memoryStore();
    return { store, queue: new AuditQueue({ ...deps(), store, sink }) };
  };
  const input = {
    type: 'complaint.edited' as const,
    subject: { kind: 'complaint' as const, id: 'c1' },
    correlationId: 'corr',
  };

  it('persists events before flushing and clears them once sent', async () => {
    const send = jest.fn<Promise<void>, unknown[]>().mockResolvedValue(undefined);
    const { queue, store } = make({ send });
    queue.record(input);
    queue.record(input);
    expect(queue.pending()).toHaveLength(2);
    await expect(queue.flush()).resolves.toBe(2);
    expect(send).toHaveBeenCalledTimes(1);
    expect(queue.pending()).toEqual([]);
    expect(store.data.size).toBe(0);
  });

  it('keeps events when the sink fails', async () => {
    const { queue } = make({ send: () => Promise.reject(new Error('offline')) });
    queue.record(input);
    await expect(queue.flush()).resolves.toBe(0);
    expect(queue.pending()).toHaveLength(1);
  });

  it('shares one flush between concurrent callers', async () => {
    const send = jest.fn<Promise<void>, unknown[]>().mockResolvedValue(undefined);
    const { queue } = make({ send });
    queue.record(input);
    const [a, b] = await Promise.all([queue.flush(), queue.flush()]);
    expect(a).toBe(1);
    expect(b).toBe(1);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('bounds the queue, dropping the oldest events', () => {
    const { queue } = make({ send: () => Promise.resolve() });
    for (let i = 0; i < AUDIT_QUEUE_LIMIT + 3; i++) queue.record(input);
    const pending = queue.pending();
    expect(pending).toHaveLength(AUDIT_QUEUE_LIMIT);
    expect(pending[0]?.id).toBe('00000000-0000-4000-8000-000000000004');
  });

  it('treats corrupt storage as empty', () => {
    const { queue, store } = make({ send: () => Promise.resolve() });
    store.setString('audit.queue.v1', '{not json');
    expect(queue.pending()).toEqual([]);
    store.setString('audit.queue.v1', '{"a":1}');
    expect(queue.pending()).toEqual([]);
  });
});

describe('toClientAuditEvent', () => {
  it('maps to the backend wire shape with before/after maps', () => {
    const event = createAuditEvent(deps(), {
      type: 'complaint.edited',
      subject: { kind: 'complaint', id: 'c1' },
      correlationId: 'corr',
      changes: [{ field: 'priority', before: 'high', after: 'urgent' }],
    });
    expect(toClientAuditEvent(event)).toEqual({
      at: '2026-11-28T09:30:00.000Z',
      action: 'complaint.edited',
      entityType: 'complaint',
      entityId: 'c1',
      before: { priority: 'high' },
      after: { priority: 'urgent' },
      correlationId: 'corr',
      context: { platform: 'ios', appVersion: '0.1.0' },
    });
    expect(toClientAuditEvent({ ...event, changes: undefined })).not.toHaveProperty(
      'before',
    );
    // The server takes the actor from the session; the wire never carries one.
    expect(toClientAuditEvent(event)).not.toHaveProperty('actorId');
  });
});
