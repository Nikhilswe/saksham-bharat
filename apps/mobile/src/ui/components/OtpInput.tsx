import { useRef, useState, type ComponentRef } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { useTheme } from '../theme/ThemeProvider';

import { Text } from './Text';

export interface OtpInputProps {
  value: string;
  onChange: (code: string) => void;
  /** Called once all digits are entered. */
  onComplete?: (code: string) => void;
  length?: number;
  /** Shows the error outline; the message is rendered by the screen. */
  invalid?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
  accessibilityLabel: string;
  testID?: string;
}

const CELL_HEIGHT = 56;

/** Keeps digits only, capped at `length` (pasted codes and SMS autofill included). */
export function sanitizeCode(raw: string, length: number): string {
  return raw.replace(/\D/g, '').slice(0, length);
}

/**
 * One-time-code entry: a single real TextInput (so iOS `oneTimeCode` and Android SMS
 * autofill work, and screen readers see one field) drawn as separate digit cells.
 */
export function OtpInput({
  value,
  onChange,
  onComplete,
  length = 6,
  invalid = false,
  disabled = false,
  autoFocus = true,
  accessibilityLabel,
  testID,
}: OtpInputProps) {
  const theme = useTheme();
  const { colors } = theme;
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [focused, setFocused] = useState(false);

  return (
    <Pressable
      onPress={() => input.current?.focus()}
      accessible={false}
      style={[styles.row, { gap: theme.spacing.sm }]}
    >
      {Array.from({ length }, (_, i) => {
        const active = focused && i === Math.min(value.length, length - 1);
        const borderColor = invalid
          ? colors.status.danger.fg
          : active
            ? colors.focusRing
            : colors.border;
        return (
          <View
            key={i}
            style={[
              styles.cell,
              {
                borderColor,
                borderRadius: theme.radius.md,
                backgroundColor: colors.surface,
              },
              active || invalid ? styles.borderStrong : styles.borderNormal,
            ]}
          >
            <Text variant="title1">{value[i] ?? ''}</Text>
          </View>
        );
      })}
      <TextInput
        ref={input}
        testID={testID}
        value={value}
        onChangeText={raw => {
          const code = sanitizeCode(raw, length);
          onChange(code);
          if (code.length === length) onComplete?.(code);
        }}
        editable={!disabled}
        autoFocus={autoFocus}
        onFocus={() => {
          setFocused(true);
        }}
        onBlur={() => {
          setFocused(false);
        }}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="sms-otp"
        maxLength={length}
        caretHidden
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ disabled }}
        style={[StyleSheet.absoluteFill, styles.hidden]}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row' },
  borderNormal: { borderWidth: 1 },
  borderStrong: { borderWidth: 2 },
  cell: { flex: 1, height: CELL_HEIGHT, alignItems: 'center', justifyContent: 'center' },
  // Invisible but still focusable and tappable; the cells draw the digits.
  hidden: { opacity: 0.02 },
});
