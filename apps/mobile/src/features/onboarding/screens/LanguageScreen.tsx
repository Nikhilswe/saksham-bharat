import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { ENABLED_LANGUAGES, isUiLanguage, type UiLanguage } from '@lib/i18n';
import { useSettings } from '@lib/settings';
import { Banner, Button, Logo, OptionGroup, Section, Text, useTheme } from '@ui';

import { OnboardingFrame } from '../components/OnboardingFrame';

export interface LanguageScreenProps {
  onContinue: () => void;
}

/** Step 1: the UI language. Applies instantly, so the next steps are already translated. */
export function LanguageScreen({ onContinue }: LanguageScreenProps) {
  const { t, i18n } = useTranslation(['onboarding', 'common', 'errors']);
  const chosen = useSettings(s => s.language);
  const setLanguage = useSettings(s => s.setLanguage);
  const theme = useTheme();
  const current: UiLanguage =
    chosen ?? (isUiLanguage(i18n.language) ? i18n.language : 'en');

  return (
    <OnboardingFrame
      testID="onboarding-language"
      step="language"
      title={t('language.title')}
      subtitle={t('language.subtitle')}
      footer={
        <Button
          testID="language-continue"
          label={t('common:actions.continue')}
          onPress={() => {
            setLanguage(current);
            onContinue();
          }}
          icon="forward"
          iconPosition="end"
          size="lg"
          fullWidth
        />
      }
    >
      <View style={[styles.brand, { gap: theme.spacing.md }]}>
        <Logo size={36} />
        <View>
          <Text variant="title2">{t('common:appName')}</Text>
          <Text variant="footnote" tone="secondary">
            {t('language.tagline')}
          </Text>
        </View>
      </View>
      <Section>
        <OptionGroup
          testID="language-options"
          label={t('language.label')}
          layout="list"
          value={current}
          onChange={setLanguage}
          options={ENABLED_LANGUAGES.map(l => ({
            value: l.code as UiLanguage,
            label: l.code === 'en' ? l.nativeName : `${l.nativeName} (${l.englishName})`,
          }))}
        />
      </Section>
      <Banner
        tone="info"
        icon="globe"
        title={t('language.moreTitle')}
        message={t('language.moreMessage')}
      />
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({
  brand: { flexDirection: 'row', alignItems: 'center' },
});
