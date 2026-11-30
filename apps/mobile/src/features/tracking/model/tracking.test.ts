import { isDraft, slaTone, stepSubtitle, trackingActions } from './tracking';

describe('tracking model', () => {
  it('maps SLA states to chip tones', () => {
    expect(slaTone({ kind: 'none' })).toBeNull();
    expect(slaTone({ kind: 'onTrack', days: 4 })).toBe('info');
    expect(slaTone({ kind: 'dueSoon', days: 1 })).toBe('warning');
    expect(slaTone({ kind: 'overdue', days: 2 })).toBe('danger');
  });

  it('chooses a subtitle per step state', () => {
    expect(stepSubtitle({ key: 'filed', state: 'done', note: 'NDMC/1' })).toEqual({
      key: 'done',
      ref: 'NDMC/1',
    });
    expect(stepSubtitle({ key: 'filed', state: 'done' })).toEqual({
      key: 'done',
      ref: '',
    });
    expect(stepSubtitle({ key: 'assigned', state: 'done', at: 'x' })).toEqual({
      key: 'done',
      date: 'x',
    });
    expect(stepSubtitle({ key: 'assigned', state: 'current' })).toEqual({
      key: 'pending',
    });
    expect(stepSubtitle({ key: 'received', state: 'current' })).toBeNull();
    expect(stepSubtitle({ key: 'resolved', state: 'upcoming' })).toBeNull();
  });

  it('orders the allowed actions, primary first', () => {
    expect(trackingActions('ASSIGNED')).toEqual(['askUpdate', 'escalate']);
    expect(trackingActions('RESOLVED_PENDING_CONFIRMATION')).toEqual([
      'confirmResolved',
      'reopen',
    ]);
    expect(trackingActions('CLOSED')).toEqual([]);
  });

  it('knows drafts', () => {
    expect(isDraft('DRAFT_READY')).toBe(true);
    expect(isDraft('FILED')).toBe(false);
  });
});
