import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import { categoryMeta, slaState, statusTone } from '@domain';

import { relativeTime } from './format';

import type { CategoryGlyph, CategoryTone, SlaState, StatusToneName } from '@domain';
import type { ComplaintSummary } from '@saksham/contracts';

/** What a complaint list row shows; matches the design system's `ReportCard` props. */
export interface SummaryCard {
  title: string;
  meta: string;
  statusLabel: string;
  statusTone: StatusToneName;
  detail: string;
  icon: CategoryGlyph;
  tone: CategoryTone;
  progress: number;
  progressLabel: string;
}

/** Localised SLA chip text, or null when there's nothing to show. */
export function useSlaLabel() {
  const { t } = useTranslation();
  return useCallback(
    (sla: SlaState): string | null =>
      sla.kind === 'none' ? null : t(`sla.${sla.kind}`, { count: sla.days }),
    [t],
  );
}

/** Localised, shared copy for complaint rows (Home, Reports). */
export function useSummaryCard() {
  const { t } = useTranslation();
  const slaLabel = useSlaLabel();
  return useCallback(
    (s: ComplaintSummary, now: Date): SummaryCard => {
      const meta = categoryMeta(s.category);
      const rel = relativeTime(s.updatedAt, now);
      const updated =
        rel.unit === 'justNow'
          ? t('time.justNow')
          : t(`time.${rel.unit}`, { count: rel.count });
      const sla = slaLabel(slaState(s.slaDueAt, s.status, now));
      return {
        title: s.title ?? t(`status.${s.status}`),
        meta: [s.publicRef, s.ward].filter(Boolean).join(' · '),
        statusLabel: t(`status.${s.status}`),
        statusTone: statusTone(s.status),
        detail: sla ?? updated,
        icon: meta.glyph,
        tone: meta.tone,
        progress: s.progress,
        progressLabel: t('a11y.progress'),
      };
    },
    [slaLabel, t],
  );
}
