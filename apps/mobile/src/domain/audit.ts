import type { AuditSink, Clock, IdGenerator, KeyValueStore } from './ports';
import type { ClientAuditEvent, EditableDraftFields } from '@saksham/contracts';
import type { z } from 'zod';

/**
 * App-level audit trail (brief §6, ADR 0021): one event per user action on a
 * complaint, consent or account, with who / what / when / where / correlation ID.
 * Edits carry each changed field's before and after value.
 */
export const AUDIT_EVENT_TYPES = [
  'auth.signed_in',
  'auth.signed_out',
  'consent.granted',
  'consent.withdrawn',
  'complaint.created',
  'complaint.edited',
  'complaint.details_added',
  'complaint.submitted',
  'complaint.escalated',
  'complaint.update_requested',
  'complaint.resolution_confirmed',
  'complaint.reopened',
  'account.export_requested',
  'account.deletion_requested',
  'billing.checkout_started',
  'billing.plan_purchased',
] as const;
export type AuditEventType = (typeof AUDIT_EVENT_TYPES)[number];

export type AuditValue = string | number | boolean | null | AuditObject | AuditValue[];
export interface AuditObject {
  [key: string]: AuditValue;
}

export interface FieldChange {
  field: string;
  before: AuditValue;
  after: AuditValue;
}

export interface AuditContext {
  platform: 'ios' | 'android' | 'web';
  appVersion: string;
  /** Screen the action came from, e.g. `DraftReview`. */
  screen?: string;
}

export interface AuditEvent {
  id: string;
  type: AuditEventType;
  /** Who: null before sign-in completes. */
  actorId: string | null;
  /** What. */
  subject: { kind: 'complaint' | 'consent' | 'account' | 'subscription'; id: string };
  /** When (ISO-8601). */
  at: string;
  /** Where. */
  context: AuditContext;
  correlationId: string;
  changes?: FieldChange[];
  metadata?: Record<string, string | number | boolean>;
}

function toAuditValue(value: unknown): AuditValue {
  if (value === undefined || value === null) return null;
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  )
    return value;
  if (Array.isArray(value)) return value.map(toAuditValue);
  if (typeof value === 'object') {
    const out: AuditObject = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) out[k] = toAuditValue(v);
    }
    return out;
  }
  return null;
}

/** Order-independent deep equality for JSON-like values. */
export function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null)
    return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a).filter(k => (a as Record<string, unknown>)[k] !== undefined);
  const kb = Object.keys(b).filter(k => (b as Record<string, unknown>)[k] !== undefined);
  if (ka.length !== kb.length) return false;
  return ka.every(k =>
    deepEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]),
  );
}

export type DraftFieldName = keyof EditableDraftFields;

/** Field-level before/after diff of two drafts. Only changed fields are returned. */
export function diffDraftFields(
  before: EditableDraftFields,
  after: EditableDraftFields,
): FieldChange[] {
  const fields: DraftFieldName[] = [
    'title',
    'description',
    'category',
    'departmentId',
    'place',
    'priority',
  ];
  return fields
    .filter(f => !deepEqual(before[f], after[f]))
    .map(f => ({
      field: f,
      before: toAuditValue(before[f]),
      after: toAuditValue(after[f]),
    }));
}

/** The changed fields as a partial, ready for `UpdateDraftRequest.changes`. */
export function changedDraftFields(
  before: EditableDraftFields,
  after: EditableDraftFields,
): Partial<EditableDraftFields> {
  const out: Partial<EditableDraftFields> = {};
  for (const change of diffDraftFields(before, after)) {
    const f = change.field as DraftFieldName;
    Object.assign(out, { [f]: after[f] });
  }
  return out;
}

export interface AuditDeps {
  clock: Clock;
  ids: IdGenerator;
  context: AuditContext;
  /** Current signed-in user, if any. */
  actorId: () => string | null;
}

export type NewAuditEvent = Omit<AuditEvent, 'id' | 'at' | 'context' | 'actorId'> & {
  screen?: string;
};

export function createAuditEvent(deps: AuditDeps, input: NewAuditEvent): AuditEvent {
  const { screen, ...rest } = input;
  return {
    ...rest,
    id: deps.ids.uuid(),
    at: deps.clock.now().toISOString(),
    actorId: deps.actorId(),
    context: screen ? { ...deps.context, screen } : deps.context,
  };
}

/**
 * The wire shape the backend accepts at `POST /v1/audit/events` (contracts `ClientAuditEvent`).
 * Field changes become `before`/`after` maps keyed by field. There is deliberately no actor:
 * the server takes it from the session, since an app-supplied actor could be forged.
 */
export type ClientAuditEventWire = z.infer<typeof ClientAuditEvent>;

export const CLIENT_AUDIT_MAX_BATCH = 100;

export function toClientAuditEvent(event: AuditEvent): ClientAuditEventWire {
  const wire: ClientAuditEventWire = {
    at: event.at,
    action: event.type,
    entityType: event.subject.kind,
    entityId: event.subject.id,
    // The same value sent as X-Correlation-Id with this action's API call.
    correlationId: event.correlationId,
    context: event.context,
  };
  if (event.changes?.length) {
    wire.before = Object.fromEntries(event.changes.map(c => [c.field, c.before]));
    wire.after = Object.fromEntries(event.changes.map(c => [c.field, c.after]));
  }
  return wire;
}

const QUEUE_KEY = 'audit.queue.v1';
/** Bound so a long offline period can't fill the device; oldest events drop first. */
export const AUDIT_QUEUE_LIMIT = 500;
export const AUDIT_BATCH_SIZE = 50;

/**
 * Durable, offline-first audit queue. Events are persisted before `record` returns,
 * then flushed to the sink in batches. A failed flush keeps the events for next time.
 */
export class AuditQueue {
  private flushing: Promise<number> | null = null;

  constructor(
    private readonly deps: AuditDeps & { store: KeyValueStore; sink: AuditSink },
  ) {}

  pending(): AuditEvent[] {
    const raw = this.deps.store.getString(QUEUE_KEY);
    if (!raw) return [];
    try {
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as AuditEvent[]) : [];
    } catch {
      return [];
    }
  }

  private save(events: AuditEvent[]): void {
    if (events.length === 0) this.deps.store.remove(QUEUE_KEY);
    else this.deps.store.setString(QUEUE_KEY, JSON.stringify(events));
  }

  record(input: NewAuditEvent): AuditEvent {
    const event = createAuditEvent(this.deps, input);
    this.save([...this.pending(), event].slice(-AUDIT_QUEUE_LIMIT));
    return event;
  }

  /** Sends queued events. Concurrent calls share one flush. Resolves with the count sent. */
  flush(): Promise<number> {
    this.flushing ??= this.doFlush().finally(() => {
      this.flushing = null;
    });
    return this.flushing;
  }

  private async doFlush(): Promise<number> {
    let sent = 0;
    for (;;) {
      const batch = this.pending().slice(0, AUDIT_BATCH_SIZE);
      if (batch.length === 0) return sent;
      try {
        await this.deps.sink.send(batch);
      } catch {
        return sent;
      }
      const sentIds = new Set(batch.map(e => e.id));
      this.save(this.pending().filter(e => !sentIds.has(e.id)));
      sent += batch.length;
    }
  }
}
