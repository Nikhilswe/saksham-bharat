import { useTranslation } from 'react-i18next';

import { EmptyState, ListRow, RowDivider, Screen, ScreenHeader, Section } from '@ui';

import type { IconName } from '@ui';

const PREVIEW: { key: 'find' | 'apply' | 'track'; icon: IconName }[] = [
  { key: 'find', icon: 'sparkle' },
  { key: 'apply', icon: 'edit' },
  { key: 'track', icon: 'reports' },
];

/** M9 placeholder: Schemes is out of Phase 1 scope; this sets expectations clearly. */
export function SchemesScreen() {
  const { t } = useTranslation('schemes');
  return (
    <Screen testID="schemes-screen" scroll withNavBar>
      <ScreenHeader title={t('title')} subtitle={t('subtitle')} size="large" />
      <Section>
        <EmptyState icon="schemes" title={t('emptyTitle')} message={t('emptyMessage')} />
      </Section>
      <Section title={t('previewTitle')}>
        {PREVIEW.map((item, i) => (
          <PreviewRow key={item.key} item={item} divider={i > 0} />
        ))}
      </Section>
    </Screen>
  );
}

function PreviewRow({
  item,
  divider,
}: {
  item: (typeof PREVIEW)[number];
  divider: boolean;
}) {
  const { t } = useTranslation('schemes');
  return (
    <>
      {divider ? <RowDivider /> : null}
      <ListRow
        icon={item.icon}
        iconTone="lavender"
        title={t(`previewItems.${item.key}.title`)}
        subtitle={t(`previewItems.${item.key}.body`)}
      />
    </>
  );
}
