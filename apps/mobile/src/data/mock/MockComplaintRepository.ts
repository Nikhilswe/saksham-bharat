import {
  AddDetailsRequest,
  AskUpdateRequest,
  assertTransition,
  CATEGORIES,
  ConfirmResolutionRequest,
  CreateComplaintRequest,
  EscalateRequest,
  isTerminal,
  SubmitComplaintRequest,
  UpdateDraftRequest,
} from '@saksham/contracts';

import { isActive, toSummary } from '@domain';
import { AppError } from '@lib/errors';

import { buildDraft, department, DEPARTMENTS } from './seed';

import type { MockBackend, PendingTransition } from './backend';
import type { IdempotencyCache, MockRuntime } from './runtime';
import type {
  Clock,
  ComplaintRepository,
  IdGenerator,
  ListComplaintsQuery,
  WriteContext,
} from '@domain';
import type {
  Category,
  Complaint,
  ComplaintPage,
  ComplaintStatus,
  TimelineEvent,
} from '@saksham/contracts';
import type { z } from 'zod';

/** Time from submit to "filed on portal" in the mock pipeline. */
const FILING_DELAY_MS = { default: 8000, e2e: 800 } as const;
const SLA_DAYS = 7;
const DAY = 24 * 60 * 60 * 1000;

/**
 * In-memory complaints API with the backend's rules: the contract state machine,
 * optimistic concurrency on drafts, idempotent writes and a simulated pipeline
 * (DRAFTING → DRAFT_READY, SUBMITTED → FILED) that advances with time.
 */
export class MockComplaintRepository implements ComplaintRepository {
  /** Every write's headers, for tests and the dev network log. */
  readonly writes: { method: string; ctx: WriteContext }[] = [];

  constructor(
    private readonly rt: MockRuntime,
    private readonly db: MockBackend,
    private readonly idem: IdempotencyCache,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
    /** Throws QUOTA_EXCEEDED when this month's allowance is used (billing mock). */
    private readonly assertQuota: () => void = () => undefined,
  ) {}

  private nowIso(): string {
    return this.clock.now().toISOString();
  }

  private event(
    status: ComplaintStatus,
    actor: TimelineEvent['actor'],
    note?: string,
  ): TimelineEvent {
    return { id: this.ids.uuid(), status, at: this.nowIso(), actor, note };
  }

  /** Applies pipeline transitions that are due. */
  private advance(): void {
    const now = this.clock.now().getTime();
    const due = this.db.pending.filter(p => p.at <= now);
    if (due.length === 0) return;
    this.db.pending = this.db.pending.filter(p => p.at > now);
    for (const p of due) {
      const c = this.db.complaints.get(p.complaintId);
      if (!c) continue;
      if (p.to === 'DRAFT_READY' && c.status === 'DRAFTING') this.finishDraft(c, p);
      if (p.to === 'FILED' && c.status === 'SUBMITTED') this.file(c);
    }
    this.db.save();
  }

  private pickCategory(): Category {
    if (this.rt.profile === 'e2e') return 'streetlight';
    const candidates = CATEGORIES.filter(c => c !== 'other');
    return candidates[Math.floor(this.rt.random() * candidates.length)] ?? 'other';
  }

  private finishDraft(c: Complaint, p: PendingTransition): void {
    const withDetails = p.withDetails ?? false;
    const at = this.nowIso();
    const next = c.draft
      ? {
          ...c.draft,
          description: withDetails
            ? `${c.draft.description} The citizen added: the problem is worse at night and several neighbours have noticed it.`
            : c.draft.description,
          version: c.draft.version + 1,
          updatedAt: at,
        }
      : buildDraft(
          this.pickCategory(),
          at,
          p.place,
          this.rt.profile === 'e2e' ? 0.9 : 0.55 + this.rt.random() * 0.4,
        );
    Object.assign(c, {
      status: assertTransition(c.status, 'DRAFT_READY'),
      draft: next,
      updatedAt: at,
    });
  }

  private file(c: Complaint): void {
    const at = this.nowIso();
    const dept = department(c.draft?.departmentId ?? 'cpgrams');
    const reference = `${(dept.portal ?? 'cpgrams').toUpperCase()}/2026/${Math.floor(10000 + this.rt.random() * 89999).toString()}`;
    Object.assign(c, {
      status: assertTransition(c.status, 'FILED'),
      filing: { portal: dept.portal ?? 'cpgrams', reference, filedAt: at },
      timeline: [
        ...c.timeline,
        this.event('FILED', 'portal', `Portal reference ${reference}`),
      ],
      updatedAt: at,
    });
  }

  private find(id: string): Complaint {
    this.advance();
    const c = this.db.complaints.get(id);
    if (!c) throw new AppError('NOT_FOUND', { message: `Complaint ${id}` });
    return c;
  }

  private snapshot(c: Complaint): Complaint {
    // JSON copy: callers must never mutate the "server" state (and Hermes may lack structuredClone).
    return JSON.parse(JSON.stringify(c)) as Complaint;
  }

  private write<T>(method: string, ctx: WriteContext, fn: () => T): Promise<T> {
    this.writes.push({ method, ctx });
    return this.idem.run(`${method}:${ctx.idempotencyKey}`, () =>
      this.rt.call(method, () => {
        const result = fn();
        this.db.save();
        return result;
      }),
    );
  }

  private move(
    c: Complaint,
    to: ComplaintStatus,
    actor: TimelineEvent['actor'],
    note?: string,
  ): void {
    try {
      c.status = assertTransition(c.status, to);
    } catch (error) {
      throw new AppError('ILLEGAL_TRANSITION', { message: String(error), cause: error });
    }
    c.timeline = [...c.timeline, this.event(to, actor, note)];
    c.updatedAt = this.nowIso();
  }

  list(query: ListComplaintsQuery): Promise<ComplaintPage> {
    return this.rt.call('complaints.list', () => {
      this.advance();
      const filter = query.filter ?? 'all';
      const items = [...this.db.complaints.values()]
        .filter(c => c.status !== 'DRAFTING' || filter === 'all')
        .filter(c =>
          filter === 'all'
            ? true
            : filter === 'active'
              ? isActive(c.status)
              : isTerminal(c.status),
        )
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .map(toSummary);
      const start = query.cursor ? Number(query.cursor) : 0;
      const limit = query.limit ?? 20;
      const page = items.slice(start, start + limit);
      const next = start + limit < items.length ? String(start + limit) : null;
      return { items: page, nextCursor: next };
    });
  }

  get(id: string): Promise<Complaint> {
    return this.rt.call('complaints.get', () => this.snapshot(this.find(id)));
  }

  create(req: CreateComplaintRequest, ctx: WriteContext): Promise<Complaint> {
    return this.write('complaints.create', ctx, () => {
      const body = CreateComplaintRequest.parse(req);
      this.assertQuota();
      const missing = body.mediaIds.filter(id => !this.db.uploaded.has(id));
      if (missing.length) {
        throw new AppError('VALIDATION_FAILED', {
          fieldErrors: { mediaIds: ['Media not uploaded'] },
        });
      }
      const at = this.nowIso();
      const count = this.db.complaints.size + 1;
      const complaint: Complaint = {
        id: this.ids.uuid(),
        publicRef: `SB-2026-${(4900 + count).toString().padStart(5, '0')}`,
        status: 'DRAFTING',
        draft: null,
        mediaIds: body.mediaIds,
        filing: null,
        slaDueAt: null,
        nextFollowUpAt: null,
        timeline: [],
        createdAt: at,
        updatedAt: at,
      };
      this.db.complaints.set(complaint.id, complaint);
      this.db.pending.push({
        complaintId: complaint.id,
        to: 'DRAFT_READY',
        at: this.clock.now().getTime() + this.rt.settings.draftingMs,
        place: body.place,
      });
      if (this.rt.settings.draftingMs === 0) this.advance();
      return this.snapshot(this.find(complaint.id));
    });
  }

  updateDraft(
    id: string,
    req: z.input<typeof UpdateDraftRequest>,
    ctx: WriteContext,
  ): Promise<Complaint> {
    return this.write('complaints.updateDraft', ctx, () => {
      const body = UpdateDraftRequest.parse(req);
      const c = this.find(id);
      if (c.status !== 'DRAFT_READY' || !c.draft) {
        throw new AppError('ILLEGAL_TRANSITION', {
          message: `Can't edit a ${c.status} complaint`,
        });
      }
      if (body.expectedVersion !== c.draft.version) {
        throw new AppError('CONFLICT', {
          message: `Draft is at version ${c.draft.version}`,
        });
      }
      const changes = body.changes;
      const departmentId = changes.departmentId ?? c.draft.departmentId;
      c.draft = {
        ...c.draft,
        ...changes,
        department: department(departmentId),
        version: c.draft.version + 1,
        editedFields: [
          ...new Set([
            ...c.draft.editedFields,
            ...(Object.keys(changes) as (keyof typeof changes)[]),
          ]),
        ],
        updatedAt: this.nowIso(),
      };
      c.updatedAt = this.nowIso();
      return this.snapshot(c);
    });
  }

  addDetails(
    id: string,
    req: z.input<typeof AddDetailsRequest>,
    ctx: WriteContext,
  ): Promise<Complaint> {
    return this.write('complaints.addDetails', ctx, () => {
      const body = AddDetailsRequest.parse(req);
      const c = this.find(id);
      if (c.draft?.version !== body.expectedVersion) {
        throw new AppError('CONFLICT', { message: 'Stale draft version' });
      }
      if (!this.db.uploaded.has(body.audioMediaId)) {
        throw new AppError('VALIDATION_FAILED', {
          fieldErrors: { audioMediaId: ['Media not uploaded'] },
        });
      }
      c.status = assertTransition(c.status, 'DRAFTING');
      c.mediaIds = [...c.mediaIds, body.audioMediaId].slice(0, 6);
      c.updatedAt = this.nowIso();
      this.db.pending.push({
        complaintId: id,
        to: 'DRAFT_READY',
        at: this.clock.now().getTime() + this.rt.settings.draftingMs,
        withDetails: true,
      });
      if (this.rt.settings.draftingMs === 0) this.advance();
      return this.snapshot(this.find(id));
    });
  }

  submit(
    id: string,
    req: z.input<typeof SubmitComplaintRequest>,
    ctx: WriteContext,
  ): Promise<Complaint> {
    return this.write('complaints.submit', ctx, () => {
      const body = SubmitComplaintRequest.parse(req);
      const c = this.find(id);
      if (c.draft && body.draftVersion !== c.draft.version) {
        throw new AppError('CONFLICT', { message: 'Submitted a stale draft' });
      }
      this.move(c, 'SUBMITTED', 'citizen', 'Received by Saksham');
      c.slaDueAt = new Date(this.clock.now().getTime() + SLA_DAYS * DAY).toISOString();
      c.nextFollowUpAt = new Date(this.clock.now().getTime() + 2 * DAY).toISOString();
      this.db.pending.push({
        complaintId: id,
        to: 'FILED',
        at: this.clock.now().getTime() + FILING_DELAY_MS[this.rt.profile],
      });
      return this.snapshot(c);
    });
  }

  escalate(
    id: string,
    req: z.input<typeof EscalateRequest>,
    ctx: WriteContext,
  ): Promise<Complaint> {
    return this.write('complaints.escalate', ctx, () => {
      const body = EscalateRequest.parse(req);
      const c = this.find(id);
      this.move(
        c,
        'ESCALATED',
        'citizen',
        body.reason ? 'Escalated by citizen with a note' : 'Escalated by citizen',
      );
      return this.snapshot(c);
    });
  }

  askUpdate(
    id: string,
    req: z.input<typeof AskUpdateRequest>,
    ctx: WriteContext,
  ): Promise<Complaint> {
    return this.write('complaints.askUpdate', ctx, () => {
      AskUpdateRequest.parse(req);
      const c = this.find(id);
      if (isTerminal(c.status)) throw new AppError('ILLEGAL_TRANSITION');
      // Saksham chases the department today; the next automatic follow-up moves out.
      c.nextFollowUpAt = new Date(this.clock.now().getTime() + DAY).toISOString();
      c.updatedAt = this.nowIso();
      return this.snapshot(c);
    });
  }

  confirmResolution(
    id: string,
    req: z.input<typeof ConfirmResolutionRequest>,
    ctx: WriteContext,
  ): Promise<Complaint> {
    return this.write('complaints.confirmResolution', ctx, () => {
      const body = ConfirmResolutionRequest.parse(req);
      const c = this.find(id);
      if (body.resolved) {
        if (!this.db.uploaded.has(body.videoMediaId)) {
          throw new AppError('VALIDATION_FAILED', {
            fieldErrors: { videoMediaId: ['Media not uploaded'] },
          });
        }
        this.move(c, 'CLOSED', 'citizen', 'Citizen confirmed the fix');
        c.nextFollowUpAt = null;
      } else {
        this.move(c, 'ESCALATED', 'citizen', 'Citizen says it is not fixed');
      }
      return this.snapshot(c);
    });
  }

  listDepartments() {
    return this.rt.call('departments.list', () => DEPARTMENTS.map(d => ({ ...d })), {
      failable: false,
    });
  }
}
