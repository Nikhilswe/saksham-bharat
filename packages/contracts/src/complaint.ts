import { z } from 'zod';

import { LanguageCode, Place, Timestamp, Uuid, pageOf } from './common';
import { ComplaintStatus } from './complaint-status';

export const CATEGORIES = [
  'streetlight',
  'water_supply',
  'sewage_drainage',
  'garbage',
  'roads',
  'parks_trees',
  'electricity',
  'public_toilets',
  'stray_animals',
  'encroachment',
  'noise',
  'other',
] as const;
export const Category = z.enum(CATEGORIES);
export type Category = z.infer<typeof Category>;

export const PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;
export const Priority = z.enum(PRIORITIES);
export type Priority = z.infer<typeof Priority>;

export const Department = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  /** Portal the department receives complaints on, e.g. `cpgrams`. */
  portal: z.string().min(1).optional(),
});
export type Department = z.infer<typeof Department>;

/** Provenance of an AI-drafted field set (backend brief §5: every AI decision recorded). */
export const DraftProvenance = z.object({
  provider: z.string().min(1),
  modelId: z.string().min(1),
  promptVersion: z.string().min(1),
  /** 0–1; the app may flag low-confidence fields for review. */
  confidence: z.number().min(0).max(1),
});

export const Transcript = z.object({
  /** Detected spoken language. */
  language: LanguageCode,
  /** What the citizen said, in their own script. */
  original: z.string(),
  /** English translation. */
  english: z.string(),
});
export type Transcript = z.infer<typeof Transcript>;

/** Fields a citizen can edit on a draft. Shared by the edit form and the API. */
export const EditableDraftFields = z.object({
  title: z.string().trim().min(5).max(120),
  description: z.string().trim().min(10).max(2000),
  category: Category,
  departmentId: z.string().min(1),
  place: Place,
  priority: Priority,
});
export type EditableDraftFields = z.infer<typeof EditableDraftFields>;

/** Versioned draft (backend brief §4: `complaint_drafts` are versioned). */
export const ComplaintDraft = EditableDraftFields.extend({
  version: z.number().int().positive(),
  department: Department,
  transcript: Transcript.optional(),
  generatedBy: DraftProvenance.optional(),
  /** Fields the citizen changed from the AI's suggestion. */
  editedFields: z.array(EditableDraftFields.keyof()).default([]),
  updatedAt: Timestamp,
});
export type ComplaintDraft = z.infer<typeof ComplaintDraft>;

export const PortalFiling = z.object({
  portal: z.string().min(1),
  /** Reference number issued by the portal, e.g. a CPGRAMS registration number. */
  reference: z.string().min(1),
  filedAt: Timestamp,
});

/** One entry in the tracking timeline. */
export const TimelineEvent = z.object({
  id: Uuid,
  status: ComplaintStatus,
  at: Timestamp,
  /** Short system note, e.g. the portal reference or who it was assigned to. */
  note: z.string().max(280).optional(),
  actor: z.enum(['citizen', 'saksham', 'portal', 'ops']),
});
export type TimelineEvent = z.infer<typeof TimelineEvent>;

export const Complaint = z.object({
  id: Uuid,
  /** Human-friendly reference shown to citizens, e.g. `SB-2026-04821`. */
  publicRef: z.string().regex(/^SB-\d{4}-\d{5,}$/),
  status: ComplaintStatus,
  draft: ComplaintDraft.nullable(),
  mediaIds: z.array(Uuid).min(1).max(6),
  filing: PortalFiling.nullable(),
  /** When the department is due to resolve it; drives the SLA chip. */
  slaDueAt: Timestamp.nullable(),
  nextFollowUpAt: Timestamp.nullable(),
  timeline: z.array(TimelineEvent),
  createdAt: Timestamp,
  updatedAt: Timestamp,
});
export type Complaint = z.infer<typeof Complaint>;

/** Lightweight row for "Active reports" lists. */
export const ComplaintSummary = Complaint.pick({
  id: true,
  publicRef: true,
  status: true,
  slaDueAt: true,
  updatedAt: true,
}).extend({
  title: z.string().nullable(),
  category: Category.nullable(),
  ward: z.string().nullable(),
  /** 0–1, for the progress bar. */
  progress: z.number().min(0).max(1),
});
export type ComplaintSummary = z.infer<typeof ComplaintSummary>;
export const ComplaintPage = pageOf(ComplaintSummary);
export type ComplaintPage = z.infer<typeof ComplaintPage>;

// ---- Requests ----------------------------------------------------------------

/** Starts the pipeline. Media must already be uploaded (see `media.ts`). */
export const CreateComplaintRequest = z.object({
  mediaIds: z.array(Uuid).min(1).max(6),
  place: Place,
  capturedAt: Timestamp,
  /** Language the citizen chose or the app detected, as a hint for speech-to-text. */
  spokenLanguageHint: LanguageCode.optional(),
});
export type CreateComplaintRequest = z.infer<typeof CreateComplaintRequest>;

/**
 * Optimistic concurrency: the edit applies only if `expectedVersion` is current,
 * otherwise the API returns `CONFLICT` with the latest draft.
 */
export const UpdateDraftRequest = z.object({
  expectedVersion: z.number().int().positive(),
  changes: EditableDraftFields.partial().refine(c => Object.keys(c).length > 0, {
    message: 'At least one field must change',
  }),
});
export type UpdateDraftRequest = z.infer<typeof UpdateDraftRequest>;

/** "Add details by voice": re-drafts with an extra recording (DRAFT_READY → DRAFTING). */
export const AddDetailsRequest = z.object({
  expectedVersion: z.number().int().positive(),
  audioMediaId: Uuid,
});

export const SubmitComplaintRequest = z.object({
  /** The draft version the citizen reviewed; stale submits are rejected. */
  draftVersion: z.number().int().positive(),
});

export const EscalateRequest = z.object({
  reason: z.string().trim().max(500).optional(),
});

export const AskUpdateRequest = z
  .object({
    text: z.string().trim().min(1).max(500).optional(),
    audioMediaId: Uuid.optional(),
  })
  .refine(r => r.text !== undefined || r.audioMediaId !== undefined, {
    message: 'Provide text or a voice note',
  });

/** Citizen confirms resolution with a short video, or reopens. */
export const ConfirmResolutionRequest = z.discriminatedUnion('resolved', [
  z.object({ resolved: z.literal(true), videoMediaId: Uuid }),
  z.object({ resolved: z.literal(false), reason: z.string().trim().max(500).optional() }),
]);
