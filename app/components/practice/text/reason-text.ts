/** Why a line is on the page. One short phrase, true for that one word on that one day. */
import type { TFunction } from 'i18next';

import type { ExplainLang } from '#app/lib/lang';
import type { ItemOrigin, Unit } from '#app/lib/tutor/types';
import type { LineReason } from '../session/task';
import { dayLabel, dayNumber } from './day-label';

export interface ReasonContext {
  today: number;
  uiLanguage: string;
  explainIn: ExplainLang;
  units: readonly Unit[];
  /** The title of the own course that the line is from. null for everything else. */
  ownTitle: string | null;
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

const courseText = ({ ownTitle, t }: ReasonContext): string =>
  ownTitle === null ? t('reason.course') : t('reason.own', { title: ownTitle });

/** A model wrote an own course, so each of its lines names the course, also when there is another reason for the line. */
export function reasonText(reason: LineReason, context: ReasonContext): string {
  const text = plainReason(reason, context);
  const { ownTitle } = context;
  return ownTitle === null || text === courseText(context) ? text : `${text}. ${courseText(context)}`;
}

function plainReason(reason: LineReason, context: ReasonContext): string {
  const { t, units, explainIn } = context;
  switch (reason.kind) {
    case 'due':
      return t('reason.due');
    case 'week':
      return t('tutor:practice.reason');
    case 'missed':
      return t('reason.missed', { day: pastDayText(reason.day, { ...context, isPhrase: true }) });
    case 'origin':
      return originText(reason, context);
    case 'rule':
      return courseText(context);
    case 'weak-spot': {
      const unit = units.find((candidate) => candidate.id === reason.unitId);
      return unit === undefined ? courseText(context) : t('reason.weakSpot', { title: unit.title[explainIn] });
    }
    case 'make': {
      if (reason.from === 'unit') return courseText(context);
      return reason.from === 'own-sentence' ? t('reason.ownSentence') : t('reason.bank');
    }
  }
}
