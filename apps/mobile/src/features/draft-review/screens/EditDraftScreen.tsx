import { zodResolver } from '@hookform/resolvers/zod';
import { useNavigation, usePreventRemove } from '@react-navigation/native';
import {
  CATEGORIES,
  EditableDraftFields,
  PRIORITIES,
  type Complaint,
  type ComplaintDraft,
} from '@saksham/contracts';
import { useState, type ReactNode } from 'react';
import { Controller, useForm, useWatch, type FieldPath } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Alert } from 'react-native';

import { categoryMeta } from '@domain';
import { errorMessageKey, toAppError } from '@lib/errors';
import { useMountedRef } from '@lib/hooks';
import { useComplaint, useDepartments } from '@lib/queries';
import { useServices } from '@lib/services';
import {
  Banner,
  Button,
  ErrorState,
  LoadingState,
  OptionGroup,
  Screen,
  ScreenHeader,
  Section,
  Text,
  TextField,
} from '@ui';

import { useUpdateDraft } from '../hooks/useDraftMutations';
import {
  fieldErrorKey,
  formatCoordinate,
  toFormValues,
  type DraftFormValues,
} from '../model/draftForm';

export interface EditDraftScreenProps {
  complaintId: string;
  onClose: () => void;
  onSaved: () => void;
}

/** M7 full edit: every editable field, validated with the contract schema. */
export function EditDraftScreen({ complaintId, onClose, onSaved }: EditDraftScreenProps) {
  const { t } = useTranslation(['draft', 'common', 'errors']);
  // Polls while the pipeline is still writing the draft (e.g. opened from a link).
  const complaint = useComplaint(complaintId, { pollWhileDrafting: true });
  const header = (
    <ScreenHeader
      title={t('edit.title')}
      subtitle={t('edit.subtitle')}
      onBack={onClose}
      backIcon="close"
      backLabel={t('common:actions.close')}
    />
  );
  const draft = complaint.data?.draft;

  if (complaint.isPending || complaint.data?.status === 'DRAFTING') {
    return (
      <Screen header={header} topInset={false}>
        <LoadingState
          label={
            complaint.isPending ? t('common:states.loading') : t('review.draftingTitle')
          }
          message={complaint.isPending ? undefined : t('review.draftingMessage')}
        />
      </Screen>
    );
  }
  if (!complaint.data || !draft) {
    return (
      <Screen header={header} topInset={false}>
        <ErrorState
          title={t('errors:loadFailed')}
          message={t(errorMessageKey(complaint.error))}
          retryLabel={t('common:actions.retry')}
          onRetry={() => void complaint.refetch()}
        />
      </Screen>
    );
  }
  // Re-mount on a new version (e.g. after a conflict) so the form resets to it.
  return (
    <EditDraftForm
      key={draft.version}
      complaint={complaint.data}
      draft={draft}
      header={header}
      onSaved={onSaved}
    />
  );
}

function EditDraftForm({
  complaint,
  draft,
  header,
  onSaved,
}: {
  complaint: Complaint;
  draft: ComplaintDraft;
  header: ReactNode;
  onSaved: () => void;
}) {
  const { t } = useTranslation(['draft', 'common', 'errors']);
  const navigation = useNavigation();
  const services = useServices();
  const mounted = useMountedRef();
  const departments = useDepartments();
  const update = useUpdateDraft(complaint.id);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<unknown>(null);
  const before = toFormValues(draft);

  const form = useForm<DraftFormValues, unknown, EditableDraftFields>({
    resolver: zodResolver(EditableDraftFields),
    defaultValues: before,
    mode: 'onTouched',
  });
  const { control, handleSubmit, formState, setValue } = form;
  const place = useWatch({ control, name: 'place' });

  const message = (field: FieldPath<DraftFormValues>): string | undefined => {
    const path = field.split('.');
    let node: unknown = formState.errors;
    for (const p of path) node = (node as Record<string, unknown> | undefined)?.[p];
    const err = node as { type?: string; message?: string } | undefined;
    return err?.message || err?.type
      ? t(`edit.errors.${fieldErrorKey(field, err.type)}`)
      : undefined;
  };

  // Leaving with unsaved edits asks first (back button, swipe or close).
  const saving = update.isPending || update.isSuccess;
  usePreventRemove(formState.isDirty && !saving, ({ data }) => {
    Alert.alert(t('edit.discardTitle'), t('edit.discardMessage'), [
      { text: t('common:actions.keepEditing'), style: 'cancel' },
      {
        text: t('common:actions.discard'),
        style: 'destructive',
        onPress: () => {
          navigation.dispatch(data.action);
        },
      },
    ]);
  });

  const fillCurrentLocation = async () => {
    setLocating(true);
    setLocationError(null);
    try {
      const current = await services.location.getCurrentPlace({ timeoutMs: 10_000 });
      if (mounted.current) {
        setValue(
          'place',
          { ...place, ...current, address: place.address ?? current.address },
          { shouldDirty: true, shouldValidate: true },
        );
      }
    } catch (error) {
      if (mounted.current) setLocationError(error);
    } finally {
      if (mounted.current) setLocating(false);
    }
  };

  const save = handleSubmit(after => {
    update.run({ version: draft.version, before, after }, { onSuccess: onSaved });
  });
  const conflict = update.isError && toAppError(update.error).code === 'CONFLICT';

  return (
    <Screen
      testID="edit-draft-screen"
      topInset={false}
      keyboardAware
      header={header}
      footer={
        <Button
          testID="edit-save"
          label={t('edit.save')}
          icon="check"
          size="lg"
          fullWidth
          loading={update.isPending}
          disabled={!formState.isDirty}
          onPress={() => void save()}
        />
      }
    >
      {conflict ? (
        <Banner testID="edit-conflict" tone="warning" title={t('edit.conflict')} />
      ) : null}
      {update.isError && !conflict ? (
        <Banner tone="danger" title={t(errorMessageKey(update.error))} />
      ) : null}

      <Section title={t('edit.detailsTitle')} icon="edit">
        <Controller
          control={control}
          name="title"
          render={({ field }) => (
            <TextField
              testID="edit-title"
              label={t('edit.titleLabel')}
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              error={message('title')}
              maxLength={140}
              returnKeyType="next"
            />
          )}
        />
        <Controller
          control={control}
          name="description"
          render={({ field }) => (
            <TextField
              testID="edit-description"
              label={t('edit.descriptionLabel')}
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              error={message('description')}
              multiline
              maxLength={2000}
            />
          )}
        />
      </Section>

      <Section>
        <Controller
          control={control}
          name="category"
          render={({ field }) => (
            <OptionGroup
              testID="edit-category"
              label={t('edit.categoryLabel')}
              layout="list"
              value={field.value}
              onChange={field.onChange}
              options={CATEGORIES.map(c => ({
                value: c,
                label: t(`common:category.${c}`),
                icon: categoryMeta(c).glyph,
              }))}
            />
          )}
        />
      </Section>

      <Section>
        {departments.isPending ? (
          <LoadingState label={t('edit.departmentLoading')} />
        ) : departments.data ? (
          <Controller
            control={control}
            name="departmentId"
            render={({ field }) => (
              <OptionGroup
                testID="edit-department"
                label={t('edit.departmentLabel')}
                layout="list"
                value={field.value}
                onChange={field.onChange}
                options={departments.data.map(d => ({ value: d.id, label: d.name }))}
              />
            )}
          />
        ) : (
          <ErrorState
            title={t('errors:loadFailed')}
            retryLabel={t('common:actions.retry')}
            onRetry={() => void departments.refetch()}
          />
        )}
      </Section>

      <Section title={t('edit.locationTitle')} icon="pin">
        <Text testID="edit-pin" variant="callout" tone="secondary">
          {t('edit.pin', {
            lat: formatCoordinate(place.point.lat),
            lng: formatCoordinate(place.point.lng),
            accuracy: Math.round(place.point.accuracyM),
          })}
        </Text>
        <Button
          testID="edit-use-location"
          label={t('edit.useCurrent')}
          icon="pin"
          variant="secondary"
          size="sm"
          loading={locating}
          onPress={() => void fillCurrentLocation()}
        />
        {locationError ? (
          <Banner tone="danger" title={t(errorMessageKey(locationError))} />
        ) : null}
        <Controller
          control={control}
          name="place.address"
          render={({ field }) => (
            <TextField
              testID="edit-address"
              label={t('edit.addressLabel')}
              placeholder={t('edit.addressPlaceholder')}
              value={field.value ?? ''}
              onChangeText={v => {
                field.onChange(v || undefined);
              }}
              onBlur={field.onBlur}
              error={message('place.address')}
            />
          )}
        />
        <Controller
          control={control}
          name="place.ward"
          render={({ field }) => (
            <TextField
              testID="edit-ward"
              label={t('edit.wardLabel')}
              value={field.value ?? ''}
              onChangeText={v => {
                field.onChange(v || undefined);
              }}
              onBlur={field.onBlur}
              error={message('place.ward')}
            />
          )}
        />
      </Section>

      <Section title={t('edit.priorityTitle')} icon="flag">
        <Controller
          control={control}
          name="priority"
          render={({ field }) => (
            <OptionGroup
              testID="edit-priority"
              label={t('edit.priorityLabel')}
              value={field.value}
              onChange={field.onChange}
              options={PRIORITIES.map(p => ({
                value: p,
                label: t(`common:priority.${p}`),
              }))}
            />
          )}
        />
      </Section>
    </Screen>
  );
}
