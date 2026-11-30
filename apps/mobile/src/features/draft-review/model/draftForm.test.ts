import { EditableDraftFields } from '@saksham/contracts';

import {
  canSubmit,
  fieldErrorKey,
  formatCoordinate,
  gpsQuality,
  toFormValues,
} from './draftForm';

import type { ComplaintDraft } from '@saksham/contracts';

const draft: ComplaintDraft = {
  title: 'Streetlight not working',
  description: 'The light outside Block B has been off for a week.',
  category: 'streetlight',
  departmentId: 'ndmc-electrical',
  department: { id: 'ndmc-electrical', name: 'NDMC Electrical' },
  place: { point: { lat: 28.631512, lng: 77.2167, accuracyM: 12 }, ward: 'Ward 14' },
  priority: 'high',
  version: 3,
  editedFields: [],
  updatedAt: '2026-11-28T09:30:00.000Z',
};

describe('draft form model', () => {
  it('starts from only the editable fields, which pass the contract schema', () => {
    const values = toFormValues(draft);
    expect(Object.keys(values).sort()).toEqual([
      'category',
      'departmentId',
      'description',
      'place',
      'priority',
      'title',
    ]);
    expect(EditableDraftFields.safeParse(values).success).toBe(true);
  });

  it('maps zod issues to message keys', () => {
    expect(fieldErrorKey('title', 'too_small')).toBe('titleShort');
    expect(fieldErrorKey('title', 'too_big')).toBe('titleLong');
    expect(fieldErrorKey('description', 'too_small')).toBe('descriptionShort');
    expect(fieldErrorKey('description', 'too_big')).toBe('descriptionLong');
    expect(fieldErrorKey('place.address', 'too_big')).toBe('addressLong');
    expect(fieldErrorKey('place.ward', 'too_big')).toBe('wardLong');
    expect(fieldErrorKey('category', 'invalid_value')).toBe('required');
  });

  it('grades the GPS fix and formats coordinates', () => {
    expect(gpsQuality(12)).toBe('good');
    expect(gpsQuality(120)).toBe('approximate');
    expect(formatCoordinate(28.631512)).toBe('28.6315');
  });

  it('only submits a ready draft', () => {
    expect(canSubmit({ status: 'DRAFT_READY', draft })).toBe(true);
    expect(canSubmit({ status: 'DRAFTING', draft: null })).toBe(false);
    expect(canSubmit({ status: 'SUBMITTED', draft })).toBe(false);
  });
});
