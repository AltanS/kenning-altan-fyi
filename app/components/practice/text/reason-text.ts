/** Why a line is on the page. One short phrase, true for that one word on that one day. */
import type { TFunction } from 'i18next';

import type { ExplainLang } from '#app/lib/lang';
import type { ItemOrigin, StepReason, Unit } from '#app/lib/tutor/types';
import { dayLabel, dayNumber } from './day-label';

export interface ReasonContext {
  today: number;
  uiLanguage: string;
  explainIn: ExplainLang;
  units: readonly Unit[];
  t: TFunction<'practice'>;
}

/** The day alone ("Monday"), or as part of a sentence ("on Monday"). */
export function dayText(
  day: number,
  { isPhrase, today, uiLanguage, t }: Pick<ReasonContext, 'today' | 'uiLanguage' | 't'> & { isPhrase: boolean },
): string {
  const label = dayLabel({ day, today, uiLanguage });
  if (label.kind !== 'date') return t(`day.${label.kind}`);
  return isPhrase ? t('day.on', { day: label.text }) : label.text;
}

/**
 * The day of something that has happened. A page has a new day at midnight and practice at four, and another device
 * can be ahead. So a day after today is still today: nothing has happened tomorrow.
 */
function pastDayText(day: number, options: Parameters<typeof dayText>[1]): string {
  return dayText(Math.min(day, options.today), options);
}

export function topicText(topic: string, t: TFunction<'practice'>): string {
  return t(`topic.${topic}`, { defaultValue: topic });
}

function originText({ origin, lookups }: { origin: ItemOrigin; lookups: number }, context: ReasonContext): string {
  const { t } = context;
  if (origin.kind === 'topic') return t('reason.topic', { topic: topicText(origin.topic, t) });
  if (origin.kind !== 'page') return t(`reason.${origin.kind}`);
  if (lookups > 1) return t('reason.lookups', { count: lookups });
  const day = origin.day === null ? null : dayNumber(origin.day);
  return day === null ?
      t('reason.pageOnly')
    : t('reason.page', { day: pastDayText(day, { ...context, isPhrase: false }) });
}

export function reasonText(reason: StepReason, context: ReasonContext): string {
  const { t, units, explainIn } = context;
  switch (reason.kind) {
    case 'due':
      return t('reason.due');
    case 'missed':
      return t('reason.missed', { day: pastDayText(reason.day, { ...context, isPhrase: true }) });
    case 'origin':
      return originText(reason, context);
    case 'rule':
      return t('reason.course');
    case 'weak-spot': {
      const unit = units.find((candidate) => candidate.id === reason.unitId);
      return unit === undefined ? t('reason.course') : t('reason.weakSpot', { title: unit.title[explainIn] });
    }
    case 'make': {
      if (reason.from === 'unit') return t('reason.course');
      return reason.from === 'own-sentence' ? t('reason.ownSentence') : t('reason.bank');
    }
  }
}
