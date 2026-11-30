import { describe, expect, it } from 'vitest';

import {
  ApiError,
  AskUpdateRequest,
  assertTransition,
  canTransition,
  CheckoutRequest,
  CheckoutResult,
  citizenActions,
  Complaint,
  COMPLAINT_STATUSES,
  COMPLAINT_TRANSITIONS,
  CompleteUploadRequest,
  ConfirmResolutionRequest,
  CreateUploadRequest,
  hasRequiredConsent,
  IllegalTransitionError,
  IndianMobile,
  isTerminal,
  LANGUAGE_CODES,
  maskPhone,
  pageOf,
  planParts,
  REQUIRED_PURPOSES,
  Subscription,
  type ComplaintStatus,
  type ConsentNotice,
  type ConsentRecord,
  UpdateDraftRequest,
  VerifyOtpRequest,
} from './index';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const now = '2026-11-28T09:30:00.000Z';

describe('complaint state machine', () => {
  it('follows the happy path from the backend brief', () => {
    const path: ComplaintStatus[] = [
      'DRAFTING',
      'DRAFT_READY',
      'SUBMITTED',
      'FILED',
      'ASSIGNED',
      'RESOLVED_PENDING_CONFIRMATION',
      'CLOSED',
    ];
    path.slice(1).forEach((to, i) => {
      const from = path[i] as ComplaintStatus;
      expect(assertTransition(from, to)).toBe(to);
    });
  });

  it.each([
    ['DRAFTING', 'SUBMITTED'],
    ['DRAFT_READY', 'FILED'],
    ['CLOSED', 'ESCALATED'],
    ['REJECTED', 'DRAFTING'],
    ['SUBMITTED', 'DRAFT_READY'],
  ] as const)('rejects %s → %s', (from, to) => {
    expect(canTransition(from, to)).toBe(false);
    expect(() => assertTransition(from, to)).toThrow(IllegalTransitionError);
    try {
      assertTransition(from, to);
    } catch (e) {
      expect(e).toMatchObject({ code: 'ILLEGAL_TRANSITION', from, to });
    }
  });

  it('covers every status, and only terminal statuses have no exits', () => {
    expect(Object.keys(COMPLAINT_TRANSITIONS).sort()).toEqual(
      [...COMPLAINT_STATUSES].sort(),
    );
    for (const s of COMPLAINT_STATUSES) {
      expect(COMPLAINT_TRANSITIONS[s].length === 0).toBe(isTerminal(s));
    }
  });

  it('only offers citizen actions that lead to a legal transition', () => {
    const effect: Record<string, ComplaintStatus | null> = {
      edit: null, // edits change the draft, not the status
      submit: 'SUBMITTED',
      escalate: 'ESCALATED',
      askUpdate: null,
      confirmResolved: 'CLOSED',
      reopen: 'ESCALATED',
    };
    for (const s of COMPLAINT_STATUSES) {
      for (const action of citizenActions(s)) {
        const to = effect[action];
        if (to) expect(canTransition(s, to), `${s} → ${action}`).toBe(true);
      }
    }
    expect(citizenActions('DRAFT_READY')).toEqual(['edit', 'submit']);
    expect(citizenActions('CLOSED')).toEqual([]);
  });
});

describe('auth', () => {
  it.each(['9876543210', '+91 98765 43210', '098765 43210'])(
    'normalises %s to E.164',
    raw => {
      expect(IndianMobile.parse(raw)).toBe('+919876543210');
    },
  );

  // 1234567890 doesn't start 6–9; 011 2345 6789 is a Delhi landline.
  it.each([
    '12345',
    '+1 415 555 0100',
    'abc',
    '1234567890',
    '+91 1234567890',
    '011 2345 6789',
  ])('rejects %s', raw => {
    expect(IndianMobile.safeParse(raw).success).toBe(false);
  });

  it('validates OTP codes', () => {
    const base = { phone: '9876543210', session: 's' };
    expect(VerifyOtpRequest.safeParse({ ...base, code: '123456' }).success).toBe(true);
    expect(VerifyOtpRequest.safeParse({ ...base, code: '12ab' }).success).toBe(false);
  });

  it('masks all but the last four digits', () => {
    expect(maskPhone('+919876543210')).toBe('+91 ••••• •3210');
  });
});

describe('consent', () => {
  const notices: ConsentNotice[] = [
    { purpose: 'media_processing', version: '2026-11-28', required: true },
    { purpose: 'location', version: '2026-11-28', required: true },
    { purpose: 'portal_sharing', version: '2026-11-28', required: true },
    { purpose: 'notifications', version: '2026-11-28', required: false },
  ];
  const grant = (
    purpose: ConsentRecord['purpose'],
    at = now,
    granted = true,
    v = '2026-11-28',
  ) =>
    ({
      id: uuid(at.length),
      purpose,
      noticeVersion: v,
      granted,
      at,
    }) satisfies ConsentRecord;

  it('requires every required purpose, but not optional ones', () => {
    expect(REQUIRED_PURPOSES).toHaveLength(3);
    const records = REQUIRED_PURPOSES.map(p => grant(p));
    expect(hasRequiredConsent(records, notices)).toBe(true);
    expect(hasRequiredConsent(records.slice(1), notices)).toBe(false);
  });

  it('treats a later withdrawal as revoking consent', () => {
    const records = [
      ...REQUIRED_PURPOSES.map(p => grant(p)),
      grant('location', '2026-11-28T10:00:00.000Z', false),
    ];
    expect(hasRequiredConsent(records, notices)).toBe(false);
  });

  it('asks again when a notice version changes', () => {
    const records = REQUIRED_PURPOSES.map(p => grant(p, now, true, '2026-01-01'));
    expect(hasRequiredConsent(records, notices)).toBe(false);
  });
});

describe('media upload', () => {
  const video = {
    mediaId: uuid(1),
    kind: 'video',
    mimeType: 'video/mp4',
    sizeBytes: 5_000_000,
    durationMs: 30_000,
    sha256: 'a'.repeat(64),
  } as const;

  it('accepts a valid video', () => {
    expect(CreateUploadRequest.safeParse(video).success).toBe(true);
  });

  it.each([
    [{ durationMs: 61_000 }, 'durationMs'],
    [{ durationMs: undefined }, 'durationMs'],
    [{ mimeType: 'image/png' }, 'mimeType'],
    [{ sizeBytes: 500 * 1024 * 1024 }, 'sizeBytes'],
  ])('rejects %o', (override, path) => {
    const result = CreateUploadRequest.safeParse({ ...video, ...override });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map(i => i.path.join('.'))).toContain(path);
  });

  it('does not require a duration for images', () => {
    const image = {
      ...video,
      kind: 'image',
      mimeType: 'image/jpeg',
      durationMs: undefined,
    };
    expect(CreateUploadRequest.safeParse(image).success).toBe(true);
  });

  it('plans multipart byte ranges', () => {
    expect(planParts(12, 5)).toEqual([
      { partNumber: 1, start: 0, end: 5 },
      { partNumber: 2, start: 5, end: 10 },
      { partNumber: 3, start: 10, end: 12 },
    ]);
    expect(() => planParts(0, 5)).toThrow(RangeError);
    expect(CompleteUploadRequest.safeParse({ uploadId: 'u', parts: [] }).success).toBe(
      false,
    );
  });
});

describe('complaint requests', () => {
  it('rejects an empty draft update', () => {
    expect(
      UpdateDraftRequest.safeParse({ expectedVersion: 1, changes: {} }).success,
    ).toBe(false);
    expect(
      UpdateDraftRequest.safeParse({ expectedVersion: 1, changes: { priority: 'high' } })
        .success,
    ).toBe(true);
  });

  it('needs text or a voice note to ask for an update', () => {
    expect(AskUpdateRequest.safeParse({}).success).toBe(false);
    expect(AskUpdateRequest.safeParse({ text: 'Any news?' }).success).toBe(true);
  });

  it('needs a video to confirm resolution, but not to reopen', () => {
    expect(ConfirmResolutionRequest.safeParse({ resolved: true }).success).toBe(false);
    expect(ConfirmResolutionRequest.safeParse({ resolved: false }).success).toBe(true);
  });

  it('parses a full complaint', () => {
    const complaint = {
      id: uuid(1),
      publicRef: 'SB-2026-04821',
      status: 'FILED',
      draft: null,
      mediaIds: [uuid(2)],
      filing: { portal: 'cpgrams', reference: 'DARPG/E/2026/0001', filedAt: now },
      slaDueAt: now,
      nextFollowUpAt: null,
      timeline: [{ id: uuid(3), status: 'FILED', at: now, actor: 'portal' }],
      createdAt: now,
      updatedAt: now,
    };
    expect(Complaint.parse(complaint).status).toBe('FILED');
    expect(Complaint.safeParse({ ...complaint, publicRef: 'X-1' }).success).toBe(false);
  });
});

describe('common', () => {
  it('lists English plus the 22 scheduled languages', () => {
    expect(LANGUAGE_CODES).toHaveLength(23);
    expect(new Set(LANGUAGE_CODES).size).toBe(23);
  });

  it('describes API errors and pages', () => {
    expect(
      ApiError.safeParse({ code: 'NOT_FOUND', message: 'x', correlationId: 'c' }).success,
    ).toBe(true);
    expect(
      ApiError.safeParse({ code: 'TEAPOT', message: 'x', correlationId: 'c' }).success,
    ).toBe(false);
    const Page = pageOf(ApiError);
    expect(Page.parse({ items: [], nextCursor: null })).toEqual({
      items: [],
      nextCursor: null,
    });
  });
});

describe('billing', () => {
  it('only sells paid plans', () => {
    expect(CheckoutRequest.safeParse({ plan: 'plus' }).success).toBe(true);
    expect(CheckoutRequest.safeParse({ plan: 'free' }).success).toBe(false);
  });

  it('distinguishes approved and pending checkouts', () => {
    const subscription = {
      plan: 'plus',
      validUntil: '2026-12-28T00:00:00Z',
      monthlyComplaints: 50,
      usedThisMonth: 2,
    };
    expect(CheckoutResult.parse({ status: 'approved', subscription }).status).toBe(
      'approved',
    );
    expect(
      CheckoutResult.safeParse({ status: 'pending', paymentUrl: 'https://pay.example/x' })
        .success,
    ).toBe(true);
    expect(CheckoutResult.safeParse({ status: 'approved' }).success).toBe(false);
  });

  it('allows a free plan with no expiry', () => {
    expect(
      Subscription.parse({
        plan: 'free',
        validUntil: null,
        monthlyComplaints: 5,
        usedThisMonth: 0,
      }).validUntil,
    ).toBeNull();
  });
});
