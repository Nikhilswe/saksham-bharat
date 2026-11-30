import { StyleSheet, View } from 'react-native';

import { useTheme } from '../theme/ThemeProvider';

import { Icon } from './Icon';
import { Text } from './Text';

export type TimelineStepState = 'done' | 'current' | 'upcoming';

export interface TimelineStep {
  id: string;
  title: string;
  subtitle?: string;
  state: TimelineStepState;
}

export interface TimelineProps {
  steps: TimelineStep[];
  /** Localised words for each state, read out by screen readers ("completed", …). */
  stateLabels: Record<TimelineStepState, string>;
  testID?: string;
}

const DOT = 24;

/** Vertical status timeline (Received → Filed → Assigned → Resolved). */
export function Timeline({ steps, stateLabels, testID }: TimelineProps) {
  const theme = useTheme();
  const { colors } = theme;

  return (
    <View testID={testID} accessibilityRole="list">
      {steps.map((step, index) => {
        const isLast = index === steps.length - 1;
        const done = step.state === 'done';
        const current = step.state === 'current';
        return (
          <View
            key={step.id}
            testID={testID ? `${testID}-${step.id}` : undefined}
            accessible
            accessibilityLabel={[step.title, step.subtitle, stateLabels[step.state]]
              .filter(Boolean)
              .join(', ')}
            style={[styles.row, { gap: theme.spacing.md }]}
          >
            <View style={styles.rail}>
              <View
                style={[
                  styles.dot,
                  done && { backgroundColor: colors.status.success.fg },
                  current && {
                    backgroundColor: colors.accent,
                    boxShadow: [
                      {
                        offsetX: 0,
                        offsetY: 0,
                        spreadDistance: 5,
                        color: colors.accentSubtle.bg,
                      },
                    ],
                  },
                  step.state === 'upcoming' && [
                    styles.upcoming,
                    { borderColor: colors.border },
                  ],
                ]}
              >
                {done && (
                  <Icon name="check" color={colors.surface} size={14} strokeWidth={3} />
                )}
              </View>
              {!isLast && (
                <View
                  style={[
                    styles.connector,
                    { backgroundColor: done ? colors.status.success.fg : colors.border },
                  ]}
                />
              )}
            </View>
            <View
              style={[
                styles.text,
                { gap: theme.spacing.xxs },
                !isLast && { paddingBottom: theme.spacing.xl },
              ]}
            >
              <Text
                variant="headline"
                tone={step.state === 'upcoming' ? 'secondary' : 'primary'}
              >
                {step.title}
              </Text>
              {step.subtitle ? (
                <Text variant="footnote" tone="secondary">
                  {step.subtitle}
                </Text>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row' },
  rail: { alignItems: 'center', width: DOT },
  dot: {
    width: DOT,
    height: DOT,
    borderRadius: DOT / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  connector: { width: 2, flex: 1, marginVertical: 2 },
  upcoming: { borderWidth: 2 },
  text: { flex: 1 },
});
