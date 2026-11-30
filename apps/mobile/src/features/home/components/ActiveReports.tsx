import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { useSummaryCard } from '@lib/complaintCopy';
import { errorMessageKey } from '@lib/errors';
import { useNow } from '@lib/hooks';
import {
  EmptyState,
  ErrorState,
  ReportCard,
  ReportCardSkeleton,
  Section,
  useTheme,
} from '@ui';

import type { ComplaintSummary } from '@saksham/contracts';

export interface ActiveReportsProps {
  items: ComplaintSummary[] | undefined;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  onOpen: (id: string) => void;
  onSeeAll: () => void;
  onReport: () => void;
}

/** "Active reports": loading skeletons, empty and error states, or up to three cards. */
export function ActiveReports({
  items,
  loading,
  error,
  onRetry,
  onOpen,
  onSeeAll,
  onReport,
}: ActiveReportsProps) {
  const { t } = useTranslation(['home', 'common', 'errors']);
  const theme = useTheme();
  const toCard = useSummaryCard();
  // Relative times refresh each minute; no faster timer needed.
  const now = useNow(60_000);

  let body;
  if (loading && !items) {
    body = (
      <View
        accessible
        accessibilityLabel={t('active.loading')}
        style={{ gap: theme.spacing.md }}
      >
        <ReportCardSkeleton />
        <ReportCardSkeleton />
      </View>
    );
  } else if (error && !items) {
    body = (
      <ErrorState
        testID="home-reports-error"
        title={t('errors:loadFailed')}
        message={t(errorMessageKey(error))}
        retryLabel={t('common:actions.retry')}
        onRetry={onRetry}
      />
    );
  } else if (!items || items.length === 0) {
    body = (
      <EmptyState
        testID="home-reports-empty"
        title={t('active.emptyTitle')}
        message={t('active.emptyMessage')}
        actionLabel={t('active.emptyAction')}
        onAction={onReport}
      />
    );
  } else {
    body = (
      <View style={{ gap: theme.spacing.md }}>
        {items.map(item => {
          const card = toCard(item, now);
          return (
            <ReportCard
              key={item.id}
              testID={`home-report-${item.publicRef}`}
              {...card}
              accessibilityHint={t('active.openHint')}
              onPress={() => {
                onOpen(item.id);
              }}
            />
          );
        })}
      </View>
    );
  }

  return (
    <Section
      variant="plain"
      title={t('active.title')}
      subtitle={t('active.subtitle')}
      actionLabel={items?.length ? t('common:actions.seeAll') : undefined}
      onAction={onSeeAll}
    >
      {body}
    </Section>
  );
}
