import type { EditableDraftFields, ComplaintDraft, Complaint } from '@saksham/contracts';
import type { FieldPath } from 'react-hook-form';
import type { z } from 'zod';

export type DraftFormValues = z.input<typeof EditableDraftFields>;

/** The edit form starts from the draft's editable fields only. */
export function toFormValues(draft: ComplaintDraft): EditableDraftFields {
  return {
    title: draft.title,
    description: draft.description,
    category: draft.category,
    departmentId: draft.departmentId,
    place: draft.place,
    priority: draft.priority,
  };
}

export type DraftErrorKey =
  | 'titleShort'
  | 'titleLong'
  | 'descriptionShort'
  | 'descriptionLong'
  | 'required'
  | 'addressLong'
  | 'wardLong';

/**
 * Maps a zod issue (code from `EditableDraftFields`) on a form field to a localised
 * message key. Unknown combinations fall back to "required".
 */
export function fieldErrorKey(
  field: FieldPath<DraftFormValues>,
  type: string | undefined,
): DraftErrorKey {
  const big = type === 'too_big';
  switch (field) {
    case 'title':
      return big ? 'titleLong' : 'titleShort';
    case 'description':
      return big ? 'descriptionLong' : 'descriptionShort';
    case 'place.address':
      return 'addressLong';
    case 'place.ward':
      return 'wardLong';
    default:
      return 'required';
  }
}

/** Accuracy at or under this many metres reads as a good fix. */
export const GOOD_FIX_M = 50;

export function gpsQuality(accuracyM: number): 'good' | 'approximate' {
  return accuracyM <= GOOD_FIX_M ? 'good' : 'approximate';
}

/** Four decimals (~11 m) is enough for the citizen to recognise their pin. */
export function formatCoordinate(value: number): string {
  return value.toFixed(4);
}

export function canSubmit(complaint: Pick<Complaint, 'status' | 'draft'>): boolean {
  return complaint.status === 'DRAFT_READY' && complaint.draft !== null;
}
