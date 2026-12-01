import { useTranslation } from 'react-i18next';

import { errorMessageKey } from '@lib/errors';
import { useComplaint, useIsOnline } from '@lib/queries';
import {
  Banner,
  Button,
  ErrorState,
  LoadingState,
  Screen,
  ScreenHeader,
  Section,
  Skeleton,
  Text,
  useTheme,
} from '@ui';

import { DraftCard } from '../components/DraftCard';
import { MediaPreview } from '../components/MediaPreview';
import { useSubmitDraft } from '../hooks/useDraftMutations';
import { canSubmit } from '../model/draftForm';

export interface DraftReviewScreenProps {
  complaintId: string;
  onClose: () => void;
  onEdit: (id: string) => void;
  onAddVoiceDetails: (id: string) => void;
  /** After submitting: go to tracking. */
  onSubmitted: (id: string) => void;
}

/**
 * M7: media preview with GPS check, "Drafted by Saksham", transcript, add details by
 * voice, and the one primary action, Submit. Polls while the pipeline is drafting.
 */
export function DraftReviewScreen({
  complaintId,
  onClose,
  onEdit,
  onAddVoiceDetails,
  onSubmitted,
}: DraftReviewScreenProps) {
  const { t } = useTranslation(['draft', 'common', 'errors']);
  const theme = useTheme();
  const online = useIsOnline();
  const complaint = useComplaint(complaintId, { pollWhileDrafting: true });
  const submit = useSubmitDraft(complaintId);
  const c = complaint.data;
  const drafting = c?.status === 'DRAFTING';
  // The pipeline rejects a recording with no civic problem in it (or unsafe media).
  const rejected = c?.status === 'REJECTED' && !c.draft;
  const draft = c?.draft;

  const header = (
    <ScreenHeader
      title={t('review.title')}
      onBack={onClose}
      backIcon="close"
      backLabel={t('review.close')}
    />
  );

  if (complaint.isPending) {
    return (
      <Screen header={header} testID="draft-review-screen">
        <LoadingState label={t('common:states.loading')} />
      </Screen>
    );
  }
  if (!c) {
    return (
      <Screen header={header} testID="draft-review-screen">
        <ErrorState
          title={t('errors:loadFailed')}
          message={t(errorMessageKey(complaint.error))}
          retryLabel={t('common:actions.retry')}
          onRetry={() => void complaint.refetch()}
        />
      </Screen>
    );
  }

  const submittable = canSubmit(c) && online;
  return (
    <Screen
      testID="draft-review-screen"
      scroll
      header={header}
      footer={
        <>
          {!online ? (
            <Text variant="footnote" tone="secondary" align="center">
              {t('review.offline')}
            </Text>
          ) : null}
          <Button
            testID="draft-submit"
            label={t('review.submit')}
            accessibilityHint={
              draft
                ? t('review.submitHint', { department: draft.department.name })
                : undefined
            }
            icon="check"
            size="lg"
            fullWidth
            disabled={!submittable}
            loading={submit.isPending}
            onPress={() => {
              if (draft)
                submit.run(draft.version, {
                  onSuccess: () => {
                    onSubmitted(c.id);
                  },
                });
            }}
          />
        </>
      }
    >
      <MediaPreview complaint={c} />
      {rejected ? (
        <Section testID="draft-rejected" title={t('review.rejectedTitle')} icon="alert">
          <Text variant="callout" tone="secondary" accessibilityLiveRegion="polite">
            {t('review.rejectedMessage')}
          </Text>
          <Button
            label={t('review.rejectedAction')}
            icon="video"
            variant="secondary"
            onPress={onClose}
          />
        </Section>
      ) : drafting || !draft ? (
        <Section testID="draft-drafting" title={t('review.draftingTitle')} icon="sparkle">
          <Text variant="callout" tone="secondary" accessibilityLiveRegion="polite">
            {t('review.draftingMessage')}
          </Text>
          <Skeleton height={22} width="85%" radius="sm" />
          <Skeleton height={14} radius="sm" />
          <Skeleton height={14} width="70%" radius="sm" />
        </Section>
      ) : (
        <DraftCard
          draft={draft}
          onEdit={() => {
            onEdit(c.id);
          }}
          editDisabled={!online || submit.isPending}
        />
      )}
      {submit.isError ? (
        <Banner
          testID="draft-submit-error"
          tone="danger"
          title={t(errorMessageKey(submit.error))}
        />
      ) : null}
      {draft?.transcript && !drafting ? (
        <Section title={t('review.transcriptTitle')} icon="mic">
          <Text variant="body">{draft.transcript.original}</Text>
          <Text variant="caption" tone="secondary">
            {t('review.transcriptEnglish')}
          </Text>
          <Text variant="callout" tone="secondary">
            {draft.transcript.english}
          </Text>
        </Section>
      ) : null}
      {draft && !drafting ? (
        <Button
          testID="draft-add-voice"
          label={t('review.addVoice')}
          accessibilityHint={t('review.addVoiceHint')}
          icon="mic"
          variant="secondary"
          fullWidth
          disabled={!online}
          onPress={() => {
            onAddVoiceDetails(c.id);
          }}
          style={{ marginBottom: theme.spacing.sm }}
        />
      ) : null}
    </Screen>
  );
}
