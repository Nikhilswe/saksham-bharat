import { useTranslation } from 'react-i18next';

import { isUsable, usePermission, type PermissionKind } from '@lib/permissions';
import { useSettings } from '@lib/settings';
import { Button, Chip, ListRow, RowDivider, Section } from '@ui';

import { OnboardingFrame } from '../components/OnboardingFrame';

import type { IconName } from '@ui';

export interface PermissionsScreenProps {
  onDone: () => void;
}

const ROWS: { kind: Exclude<PermissionKind, 'photos'>; icon: IconName }[] = [
  { kind: 'camera', icon: 'camera' },
  { kind: 'microphone', icon: 'mic' },
  { kind: 'location', icon: 'pin' },
  { kind: 'notifications', icon: 'bell' },
];

/**
 * Step 5: permission priming. Explains each permission before the OS prompt; the
 * citizen can allow now or later, at the moment a capture needs it.
 */
export function PermissionsScreen({ onDone }: PermissionsScreenProps) {
  const { t } = useTranslation(['onboarding', 'common']);
  const setPrimed = useSettings(s => s.setPermissionsPrimed);
  const finish = () => {
    setPrimed(true);
    onDone();
  };

  return (
    <OnboardingFrame
      testID="onboarding-permissions"
      step="permissions"
      title={t('permissions.title')}
      subtitle={t('permissions.subtitle')}
      footer={
        <>
          <Button
            testID="permissions-finish"
            label={t('permissions.finish')}
            onPress={finish}
            size="lg"
            fullWidth
          />
          <Button
            testID="permissions-later"
            label={t('permissions.later')}
            onPress={finish}
            variant="ghost"
            size="sm"
            fullWidth
          />
        </>
      }
    >
      <Section>
        {ROWS.map((row, i) => (
          <PermissionRow key={row.kind} kind={row.kind} icon={row.icon} divider={i > 0} />
        ))}
      </Section>
    </OnboardingFrame>
  );
}

function PermissionRow({
  kind,
  icon,
  divider,
}: {
  kind: Exclude<PermissionKind, 'photos'>;
  icon: IconName;
  divider: boolean;
}) {
  const { t } = useTranslation(['onboarding', 'common']);
  const permission = usePermission(kind);
  const granted = isUsable(permission.state);
  const blocked = permission.state === 'blocked';
  const subtitle =
    permission.state === 'unavailable'
      ? t('permissions.unavailable')
      : blocked
        ? t('permissions.blocked')
        : t(`permissions.${kind}.body`);

  return (
    <>
      {divider ? <RowDivider /> : null}
      <ListRow
        testID={`permission-${kind}`}
        icon={icon}
        iconTone={granted ? 'sage' : 'neutral'}
        title={t(`permissions.${kind}.title`)}
        subtitle={subtitle}
        trailing={
          granted ? (
            <Chip label={t('permissions.granted')} tone="success" icon="check" />
          ) : permission.state === 'unavailable' || permission.state === null ? null : (
            <Button
              testID={`permission-${kind}-action`}
              size="sm"
              variant="secondary"
              label={
                blocked ? t('common:actions.openSettings') : t('common:actions.allow')
              }
              onPress={() => {
                if (blocked) void permission.openSettings();
                else void permission.request();
              }}
            />
          )
        }
      />
    </>
  );
}
