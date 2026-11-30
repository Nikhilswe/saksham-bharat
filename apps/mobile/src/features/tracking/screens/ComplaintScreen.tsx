import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, RefreshControl } from 'react-native';

import { trackingView } from '@domain';
import { errorMessageKey } from '@lib/errors';
import { formatDate } from '@lib/format';
import { useNow } from '@lib/hooks';
import { useComplaint, useIsOnline } from '@lib/queries';
import {
  Banner,
  Button,
  ErrorState,
  LoadingState,
  Screen,
  ScreenHeader,
  Section,
  Text,
  useTheme,
} from '@ui';

import { ComplaintTimeline } from '../components/ComplaintTimeline';
import { TrackingHeader } from '../components/TrackingHeader';
import { useEscalate, useReopen } from '../hooks/useComplaintActions';
import { isDraft, trackingActions } from '../model/tracking';

export interface ComplaintScreenProps {
  complaintId: string;
  onBack: () => void;
  onAskUpdate: (id: string) => void;
  /** Confirming a fix records a quick video (capture flow). */
  onConfirmResolved: (id: string) => void;
  onOpenDraft: (id: string) => void;
}

/** M8: header card, timeline, follow-up notice, and the actions the status allows. */
export function ComplaintScreen({
  complaintId,
  onBack,
  onAskUpdate,
  onConfirmResolved,
  onOpenDraft,
}: ComplaintScreenProps) {
  const { t, i18n } = useTranslation(['tracking', 'common', 'errors']);
  const theme = useTheme();
  const online = useIsOnline();
  const complaint = useComplaint(complaintId);
  const now = useNow(60_000);
  const escalate = useEscalate(complaintId);
  const reopen = useReopen(complaintId);
  const [notice, setNotice] = useState<string | null>(null);
  const view = useMemo(
    () => (complaint.data ? trackingView(complaint.data) : null),
    [complaint.data],
  );

  const confirmEscalate = () => {
    Alert.alert(
      t('complaint.escalateConfirm.title'),
      t('complaint.escalateConfirm.message'),
      [
        { text: t('common:actions.cancel'), style: 'cancel' },
        {
          text: t('complaint.escalateConfirm.confirm'),
          onPress: () => {
            escalate.run(undefined, {
              onSuccess: () => {
                setNotice(t('complaint.escalated'));
              },
            });
          },
        },
      ],
    );
  };
  const confirmReopen = () => {
    Alert.alert(
      t('complaint.reopenConfirm.title'),
      t('complaint.reopenConfirm.message'),
      [
        { text: t('common:actions.cancel'), style: 'cancel' },
        {
          text: t('complaint.reopenConfirm.confirm'),
          style: 'destructive',
          onPress: () => {
            reopen.run(undefined, {
              onSuccess: () => {
                setNotice(t('complaint.reopened'));
              },
            });
          },
        },
      ],
    );
  };

  const header = (
    <ScreenHeader
      title={t('complaint.title')}
      onBack={onBack}
      backLabel={t('common:actions.back')}
    />
  );

  if (complaint.isPending) {
    return (
      <Screen header={header} testID="complaint-screen">
        <LoadingState label={t('complaint.loading')} />
      </Screen>
    );
  }
  if (!complaint.data) {
    return (
      <Screen header={header} testID="complaint-screen">
        <ErrorState
          title={t('errors:loadFailed')}
          message={t(errorMessageKey(complaint.error))}
          retryLabel={t('common:actions.retry')}
          onRetry={() => void complaint.refetch()}
        />
      </Screen>
    );
  }

  const c = complaint.data;
  const actions = trackingActions(c.status);
  const actionError = escalate.error ?? reopen.error;
  const alert = view?.alert;

  return (
    <Screen
      testID="complaint-screen"
      scroll
      header={header}
      refreshControl={
        <RefreshControl
          refreshing={complaint.isRefetching}
          onRefresh={() => void complaint.refetch()}
          tintColor={theme.colors.accentText}
        />
      }
    >
      {online ? null : (
        <Banner
          tone="warning"
          icon="wifiOff"
          title={t('common:states.offlineTitle')}
          message={t('common:states.offlineMessage')}
        />
      )}
      <TrackingHeader complaint={c} now={now} />
      {isDraft(c.status) ? (
        <Banner
          testID="complaint-draft"
          tone="info"
          icon="edit"
          title={t('complaint.draftTitle')}
          message={t('complaint.draftMessage')}
          actionLabel={t('complaint.draftAction')}
          onAction={() => {
            onOpenDraft(c.id);
          }}
        />
      ) : null}
      {alert ? (
        <Banner
          testID={`complaint-alert-${alert}`}
          tone={
            alert === 'awaitingConfirmation'
              ? 'success'
              : alert === 'escalated'
                ? 'warning'
                : 'danger'
          }
          title={t(`complaint.alerts.${alert}.title`)}
          message={t(`complaint.alerts.${alert}.message`)}
        />
      ) : null}
      {notice ? <Banner testID="complaint-notice" tone="success" title={notice} /> : null}
      {actionError ? (
        <Banner tone="danger" title={t(errorMessageKey(actionError))} />
      ) : null}
      {isDraft(c.status) ? null : <ComplaintTimeline complaint={c} />}
      {c.nextFollowUpAt && !isDraft(c.status) ? (
        <Banner
          testID="complaint-follow-up"
          tone="accent"
          icon="clock"
          title={t('complaint.followUpTitle')}
          message={t('complaint.followUpMessage', {
            date: formatDate(c.nextFollowUpAt, i18n.language),
          })}
        />
      ) : null}
      {actions.length ? (
        <Section title={t('complaint.actionsTitle')}>
          {actions.map(action => {
            switch (action) {
              case 'confirmResolved':
                return (
                  <Button
                    key={action}
                    testID="complaint-confirm"
                    label={t('complaint.actions.confirm')}
                    accessibilityHint={t('complaint.actions.confirmHint')}
                    icon="video"
                    fullWidth
                    onPress={() => {
                      onConfirmResolved(c.id);
                    }}
                  />
                );
              case 'reopen':
                return (
                  <Button
                    key={action}
                    testID="complaint-reopen"
                    label={t('complaint.actions.reopen')}
                    variant="secondary"
                    fullWidth
                    loading={reopen.isPending}
                    disabled={!online}
                    onPress={confirmReopen}
                  />
                );
              case 'askUpdate':
                return (
                  <Button
                    key={action}
                    testID="complaint-ask-update"
                    label={t('complaint.actions.askUpdate')}
                    accessibilityHint={t('complaint.actions.askUpdateHint')}
                    icon="mic"
                    variant={actions[0] === 'askUpdate' ? 'primary' : 'secondary'}
                    fullWidth
                    onPress={() => {
                      onAskUpdate(c.id);
                    }}
                  />
                );
              case 'escalate':
                return (
                  <Button
                    key={action}
                    testID="complaint-escalate"
                    label={t('complaint.actions.escalate')}
                    accessibilityHint={t('complaint.actions.escalateHint')}
                    icon="escalate"
                    variant="secondary"
                    fullWidth
                    loading={escalate.isPending}
                    disabled={!online}
                    onPress={confirmEscalate}
                  />
                );
              default:
                return null;
            }
          })}
        </Section>
      ) : null}
      {c.draft ? (
        <Section title={t('complaint.detailsTitle')}>
          <Text variant="body">{c.draft.description}</Text>
        </Section>
      ) : null}
    </Screen>
  );
}
