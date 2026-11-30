import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { trackingView } from '@domain';
import { formatDate } from '@lib/format';
import { Section, Timeline, type TimelineStep } from '@ui';

import { stepSubtitle } from '../model/tracking';

import type { Complaint } from '@saksham/contracts';

/** Received → Filed on portal (reference) → Assigned → Resolved. */
export function ComplaintTimeline({ complaint }: { complaint: Complaint }) {
  const { t, i18n } = useTranslation('tracking');
  const view = useMemo(() => trackingView(complaint), [complaint]);
  const steps: TimelineStep[] = view.steps.map(step => {
    const sub = stepSubtitle(step);
    const date = sub?.date ? formatDate(sub.date, i18n.language) : '';
    return {
      id: step.key,
      title: t(`complaint.steps.${step.key}.title`),
      subtitle:
        sub === null
          ? undefined
          : sub.key === 'done'
            ? t(`complaint.steps.${step.key}.done`, { date, ref: sub.ref ?? '' })
            : step.key === 'received'
              ? undefined
              : t(`complaint.steps.${step.key}.pending`),
      state: step.state,
    };
  });

  return (
    <Section title={t('complaint.timelineTitle')} icon="flag">
      <Timeline
        testID="tracking-timeline"
        steps={steps}
        stateLabels={{
          done: t('complaint.stateLabels.done'),
          current: t('complaint.stateLabels.current'),
          upcoming: t('complaint.stateLabels.upcoming'),
        }}
      />
    </Section>
  );
}
