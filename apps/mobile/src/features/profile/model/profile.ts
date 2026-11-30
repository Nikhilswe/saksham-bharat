import type { ConsentChoices, PurposeState } from '@domain';
import type { ConsentPurpose, DataRequest } from '@saksham/contracts';

export const THEME_OPTIONS = ['system', 'light', 'dark'] as const;

/** Choices to show for current consent: what's granted now. */
export function choicesFromState(
  state: Record<ConsentPurpose, PurposeState>,
): ConsentChoices {
  return Object.fromEntries(Object.values(state).map(s => [s.notice.purpose, s.granted]));
}

/** Optional purposes switched on, out of how many. */
export function optionalSummary(state: Record<ConsentPurpose, PurposeState>): {
  on: number;
  total: number;
} {
  const optional = Object.values(state).filter(s => !s.notice.required);
  return { on: optional.filter(s => s.granted).length, total: optional.length };
}

export function anyStale(state: Record<ConsentPurpose, PurposeState>): boolean {
  return Object.values(state).some(s => s.stale);
}

export function hasChanges(
  state: Record<ConsentPurpose, PurposeState>,
  choices: ConsentChoices,
): boolean {
  return Object.values(state).some(
    s => (choices[s.notice.purpose] ?? false) !== s.granted,
  );
}

/** The latest request of each kind, for the "Your data" rows. */
export function latestRequest(
  requests: readonly DataRequest[] | undefined,
  kind: DataRequest['kind'],
): DataRequest | null {
  return (
    [...(requests ?? [])]
      .filter(r => r.kind === kind)
      .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt))[0] ?? null
  );
}

/** Mock "inject failures" switch: on = about one call in three fails. */
export const DEV_FAILURE_RATE = 0.33;
