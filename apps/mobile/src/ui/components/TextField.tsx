import { useState, type ComponentRef, type Ref } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { useTheme } from '../theme/ThemeProvider';
import { resolveTextStyle, typeScale } from '../theme/tokens/typography';

import { Text } from './Text';

export interface TextFieldProps extends Omit<
  TextInputProps,
  'style' | 'placeholderTextColor' | 'editable'
> {
  label: string;
  helper?: string;
  /** Validation message. When set, the field shows the error state. */
  error?: string;
  disabled?: boolean;
  /** Fixed text before the input, e.g. a country code. */
  prefix?: string;
  ref?: Ref<ComponentRef<typeof TextInput>>;
}

export function TextField({
  label,
  helper,
  error,
  disabled,
  prefix,
  multiline,
  onFocus,
  onBlur,
  testID,
  ref,
  ...rest
}: TextFieldProps) {
  const theme = useTheme();
  const { colors } = theme;
  const [focused, setFocused] = useState(false);
  const borderColor = error
    ? colors.status.danger.fg
    : focused
      ? colors.focusRing
      : colors.border;
  const message = error ?? helper;
  const strong = focused || !!error;

  return (
    <View style={{ gap: theme.spacing.xs }}>
      <Text
        variant="footnote"
        tone="secondary"
        nativeID={testID ? `${testID}-label` : undefined}
      >
        {label}
      </Text>
      <View
        style={[
          styles.box,
          {
            backgroundColor: colors.surface,
            borderColor,
            borderRadius: theme.radius.md,
            // Keep the text from shifting when the outline thickens.
            paddingHorizontal: theme.spacing.lg - (strong ? 1 : 0),
            gap: theme.spacing.sm,
          },
          strong ? styles.borderStrong : styles.borderNormal,
          multiline
            ? styles.multiline
            : { minHeight: theme.layout.minTouchTarget + theme.spacing.sm },
        ]}
      >
        {prefix ? (
          <Text variant="body" tone="secondary" accessibilityElementsHidden>
            {prefix}
          </Text>
        ) : null}
        <TextInput
          ref={ref}
          testID={testID}
          accessibilityLabel={label}
          accessibilityHint={error}
          accessibilityState={{ disabled: !!disabled }}
          editable={!disabled}
          multiline={multiline}
          placeholderTextColor={colors.textSecondary}
          maxFontSizeMultiplier={typeScale.body.maxFontSizeMultiplier}
          onFocus={e => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={e => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[
            resolveTextStyle('body', theme.script),
            styles.input,
            {
              color: disabled ? colors.textDisabled : colors.textPrimary,
              paddingVertical: theme.spacing.md,
            },
            multiline && styles.multilineInput,
          ]}
          {...rest}
        />
      </View>
      {message ? (
        <Text
          variant="footnote"
          color={error ? colors.status.danger.fg : colors.textSecondary}
          accessibilityLiveRegion={error ? 'polite' : 'none'}
        >
          {message}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center' },
  input: { flex: 1, textAlignVertical: 'top' },
  borderNormal: { borderWidth: 1 },
  borderStrong: { borderWidth: 2 },
  multiline: { minHeight: 112, alignItems: 'flex-start' },
  multilineInput: { minHeight: 112 },
});
