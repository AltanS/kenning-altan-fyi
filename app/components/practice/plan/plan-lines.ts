/**
 * The lines of the plan card, in words. The planner merges reasons of one kind, so every sentence here
 * holds for the whole group: no weekday, no single word. No due word is ever named, because reading the
 * answers first would spoil the recall. A new word is named, because the learner meets it before it is asked.
 */
import type { TFunction } from 'i18next';

import type { ExplainLang } from '#app/lib/lang';
import { partOf, type PlanPart, type StepReason, type Today, type Unit } from '#app/lib/tutor/types';
import { ownCourseOf, type OwnCourses } from '../own/own-courses';
import { countSteps, countText } from '../text/count-text';
import { SLOT } from '../text/fill';

export interface PlanLineText {
  part: PlanPart;
  title: string;
  /** What is in it: "4 words and 1 rule". */
  details: string[];
  /** "2 new words: istasyon, hesap", with the SLOT where the names stand. They are in the learned language. */
  named: { text: string; names: string } | null;
  /** Why it is there, one or two short sentences. */
  why: string[];
  /** The unit whose rule is new today, for "Read the rule first". */
  newUnit: Unit | null;
}

export interface PlanLinesInput {
  today: Pick<Today, 'card' | 'full'>;
  /** The new words by name. Empty when one of them was met already. */
  newWords: readonly string[];
  /** Of our course, and the parts of the own courses. */
  units: readonly Unit[];
  own: OwnCourses;
  explainIn: ExplainLang;
  /** The name of the learned language in the language of the interface. */
  language: string;
  t: TFunction<'practice'>;
}

const PARTS = ['bring-back', 'new', 'make'] as const satisfies readonly PlanPart[];
const TITLES = { 'bring-back': 'part.bringBack', new: 'part.new', make: 'part.make' } as const satisfies Record<
  PlanPart,
  string
>;
const MAX_REASONS = 2;
/** More names than this would be a list to read and not a line. */
const MAX_NAMES = 5;

function detailsOf(part: PlanPart, input: PlanLinesInput): string[] {
  const { t, language, explainIn, today } = input;
  if (part === 'make') return [t('oneSentence', { language })];
  const counts = countSteps(today.full.steps.filter((step) => partOf(step) === part));
  if (part === 'new') {
    const unit = newUnitOf(input);
    const isCounted = counts.words > 0 && namedOf(input) === null;
    return [
      ...(unit === null ? [] : [unit.title[explainIn]]),
      ...(isCounted ? [t('newWords', { count: counts.words })] : []),
    ];
  }
  return [countText(counts, t)];
}

function namedOf({ newWords, t }: PlanLinesInput): PlanLineText['named'] {
  if (newWords.length === 0 || newWords.length > MAX_NAMES) return null;
  return { text: t('newWordsNamed', { count: newWords.length, words: SLOT }), names: newWords.join(', ') };
}

function newUnitOf({ today, units }: PlanLinesInput): Unit | null {
  const { unitId } = today.card.parts.new;
  return units.find((unit) => unit.id === unitId) ?? null;
}

/** The title of a course can end with a full stop or a question mark of its own. */
const CLOSING = /[.!?…\s]+$/u;

/** The learner chose the course, so its name says more than "the next rule". null for a rule of our course. */
function ownWhy(unitId: string, { own, t }: PlanLinesInput): string | null {
  const course = ownCourseOf(own, { id: unitId })?.course;
  return course === undefined ? null : t('why.own', { title: course.title.replace(CLOSING, '') });
}

/** `things` counts words and rules, because one rule with three exercises is one thing that was hard. */
function whyText(reason: StepReason, input: PlanLinesInput & { things: number }): string {
  const { things, units, explainIn, t } = input;
  switch (reason.kind) {
    case 'due':
      return t('why.due');
    case 'missed':
      return things === 1 ? t('why.missedOne') : t('why.missed');
    case 'origin':
      return t(`why.${reason.origin.kind}`);
    case 'rule':
      return ownWhy(reason.unitId, input) ?? (reason.isNew ? t('why.nextRule') : t('why.course'));
    case 'weak-spot': {
      const unit = units.find((candidate) => candidate.id === reason.unitId);
      return unit === undefined ? t('why.course') : t('why.weakSpot', { title: unit.title[explainIn] });
    }
    case 'make': {
      if (reason.from === 'unit') return t('why.unit');
      return reason.from === 'own-sentence' ? t('why.ownSentence') : t('why.bank');
    }
  }
}

/** Only the parts that hold a step. */
export function planLineTexts(input: PlanLinesInput): PlanLineText[] {
  const { parts } = input.today.card;
  return PARTS.filter((part) => parts[part].steps > 0).map((part) => {
    const { words, rules } = countSteps(input.today.full.steps.filter((step) => partOf(step) === part));
    const why = parts[part].reasons.map((reason) => whyText(reason, { ...input, things: words + rules }));
    return {
      part,
      title: input.t(TITLES[part]),
      details: detailsOf(part, input),
      named: part === 'new' ? namedOf(input) : null,
      why: [...new Set(why)].slice(0, MAX_REASONS),
      newUnit: part === 'new' ? newUnitOf(input) : null,
    };
  });
}
