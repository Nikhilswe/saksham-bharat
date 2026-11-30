import { ProgressBar } from './ProgressBar';
import { Section } from './Section';
import { Text } from './Text';

import type { IconName } from './Icon';

export interface ProgressPanelProps {
  title: string;
  /** Current step, announced politely as it changes ("Uploading, 40%"). */
  status: string;
  message?: string;
  /** 0–1. */
  value: number;
  icon?: IconName;
  testID?: string;
}

/** A bounded section showing a long-running task's progress (uploads). */
export function ProgressPanel({
  title,
  status,
  message,
  value,
  icon = 'upload',
  testID,
}: ProgressPanelProps) {
  return (
    <Section testID={testID} title={title} icon={icon}>
      <ProgressBar value={value} accessibilityLabel={title} />
      <Text variant="callout" accessibilityLiveRegion="polite">
        {status}
      </Text>
      {message ? (
        <Text variant="footnote" tone="secondary">
          {message}
        </Text>
      ) : null}
    </Section>
  );
}
