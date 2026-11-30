import { FlashList } from '@shopify/flash-list';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useSummaryCard } from '@lib/complaintCopy';
import { errorMessageKey } from '@lib/errors';
import { useNow } from '@lib/hooks';
import { queryKeys, useIsOnline } from '@lib/queries';
import { useServices } from '@lib/services';
import {
  Banner,
  EmptyState,
  ErrorState,
  OptionGroup,
  ReportCard,
  ReportCardSkeleton,
  ScreenHeader,
  Section,
  useTheme,
} from '@ui';

import { REPORT_FILTERS, REPORTS_PAGE_SIZE, type ReportFilter } from '../model/tracking';

import type { ComplaintSummary } from '@saksham/contracts';

export interface ReportsScreenProps {
  onOpenReport: (id: string) => void;
  onReport: () => void;
}

/** Every complaint, filterable, paginated by cursor, in a recycled list (FlashList). */
export function ReportsScreen({ onOpenReport, onReport }: ReportsScreenProps) {
  const { t } = useTranslation(['tracking', 'common', 'errors']);
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { complaints } = useServices();
  const online = useIsOnline();
  const [filter, setFilter] = useState<ReportFilter>('active');
  const toCard = useSummaryCard();
  const now = useNow(60_000);

  const query = useInfiniteQuery({
    queryKey: queryKeys.complaints.list({ filter, limit: REPORTS_PAGE_SIZE }),
    queryFn: ({ pageParam }) =>
      complaints.list({ filter, limit: REPORTS_PAGE_SIZE, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: last => last.nextCursor ?? undefined,
  });
  const items = query.data?.pages.flatMap(p => p.items);

  const header = (
    <View style={{ gap: theme.spacing.lg, paddingBottom: theme.spacing.lg }}>
      <ScreenHeader
        title={t('reports.title')}
        subtitle={t('reports.subtitle')}
        size="large"
      />
      <OptionGroup
        testID="reports-filter"
        label={t('reports.filterLabel')}
        value={filter}
        onChange={setFilter}
        options={REPORT_FILTERS.map(f => ({
          value: f,
          label: t(`reports.filters.${f}`),
        }))}
      />
      {online ? null : (
        <Banner
          tone="warning"
          icon="wifiOff"
          title={t('common:states.offlineTitle')}
          message={t('common:states.offlineMessage')}
        />
      )}
    </View>
  );

  const empty = query.isPending ? (
    <View
      accessible
      accessibilityLabel={t('reports.loading')}
      style={{ gap: theme.spacing.md }}
    >
      <ReportCardSkeleton />
      <ReportCardSkeleton />
      <ReportCardSkeleton />
    </View>
  ) : query.isError ? (
    <Section>
      <ErrorState
        title={t('errors:loadFailed')}
        message={t(errorMessageKey(query.error))}
        retryLabel={t('common:actions.retry')}
        onRetry={() => void query.refetch()}
      />
    </Section>
  ) : (
    <Section>
      <EmptyState
        testID="reports-empty"
        title={t('reports.emptyTitle')}
        message={t('reports.emptyMessage')}
        actionLabel={t('reports.emptyAction')}
        onAction={onReport}
      />
    </Section>
  );

  return (
    <View
      testID="reports-screen"
      style={[styles.root, { backgroundColor: theme.colors.background }]}
    >
      <FlashList<ComplaintSummary>
        data={items ?? []}
        keyExtractor={item => item.id}
        renderItem={({ item }) => (
          <ReportCard
            testID={`report-${item.publicRef}`}
            {...toCard(item, now)}
            accessibilityHint={t('reports.openHint')}
            onPress={() => {
              onOpenReport(item.id);
            }}
          />
        )}
        ItemSeparatorComponent={() => <View style={{ height: theme.spacing.md }} />}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        ListFooterComponent={
          query.isFetchingNextPage ? (
            <ActivityIndicator
              style={{ marginTop: theme.spacing.lg }}
              color={theme.colors.accentText}
            />
          ) : null
        }
        onEndReached={() => {
          if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
        }}
        onEndReachedThreshold={0.5}
        refreshing={query.isRefetching && !query.isFetchingNextPage}
        onRefresh={() => void query.refetch()}
        contentContainerStyle={{
          paddingTop: insets.top + theme.spacing.lg,
          paddingHorizontal: theme.layout.gutter,
          paddingBottom: insets.bottom + theme.layout.navBarHeight + theme.spacing.xxxl,
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({ root: { flex: 1 } });
