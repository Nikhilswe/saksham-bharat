import { useTranslation } from 'react-i18next';

import { errorMessageKey, toAppError } from '../errors';

import type { PlaceState } from './useCapturePlace';
import type { ReportProgress } from './useStartReport';

/** Props for the design system's Chip showing a capture's GPS state. */
export function usePlaceChip(state: PlaceState, onRetry: () => void) {
  const { t } = useTranslation('capture');
  switch (state.status) {
    case 'found':
      return {
        icon: 'pin' as const,
        tone: 'success' as const,
        label: t('place.found', { accuracy: Math.round(state.place.point.accuracyM) }),
      };
    case 'failed':
      return {
        icon: 'refresh' as const,
        tone: 'warning' as const,
        label: `${t('place.failed')} · ${t('place.retry')}`,
        onPress: onRetry,
      };
    case 'finding':
      return { icon: 'pin' as const, tone: 'info' as const, label: t('place.finding') };
  }
}

/** Props for the design system's ProgressPanel during upload → drafting. */
export function useUploadPanel(progress: ReportProgress | null) {
  const { t } = useTranslation('capture');
  const uploading = !progress || progress.phase === 'uploading';
  const fraction = progress?.fraction ?? 0;
  return {
    title: t('upload.title'),
    status: uploading
      ? t('upload.uploading', { percent: Math.round(fraction * 100) })
      : t('upload.creating'),
    message: t('upload.message'),
    value: uploading ? fraction : 1,
  };
}

/**
 * Banner props for a failed capture hand-off. Running out of this month's reports
 * (QUOTA_EXCEEDED, HTTP 402) offers the Plans screen instead of a retry.
 */
export function useCaptureErrorBanner(
  error: unknown,
  actions: { onRetry?: () => void; onOpenPlans?: () => void },
) {
  const { t } = useTranslation(['capture', 'billing', 'errors', 'common']);
  if (!error) return null;
  if (toAppError(error).code === 'QUOTA_EXCEEDED') {
    return {
      tone: 'warning' as const,
      title: t('billing:quota.title'),
      message: t('errors:QUOTA_EXCEEDED'),
      actionLabel: actions.onOpenPlans ? t('billing:quota.action') : undefined,
      onAction: actions.onOpenPlans,
    };
  }
  return {
    tone: 'danger' as const,
    title: t('upload.failed'),
    message: t(errorMessageKey(error)),
    actionLabel: actions.onRetry ? t('common:actions.retry') : undefined,
    onAction: actions.onRetry,
  };
}
