/**
 * The lines of the plan card, in words. The planner merges reasons of one kind, so every sentence here
 * holds for the whole group: no weekday, no single word. No due word is ever named, because reading the
 * answers first would spoil the recall. A new word is named, because the learner meets it before it is asked.
 */
import type { TFunction } from 'i18next';

import type { ExplainLang } from '#app/lib/lang';
import { partOf, type PlanPart, type Step, type StepReason, type Today, type Unit } from '#app/lib/tutor/types';
import { countText, type WordsAndRules } from '../text/count-text';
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
  units: readonly Unit[];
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
/** The end of an item key that says in which direction a word is asked. */
const DIRECTION = /:[rp]$/u;

/** What the steps are about. A word that is met and then asked is one word, a rule with four exercises is one rule. */
function countsOf(steps: readonly Step[]): WordsAndRules {
  const keys = new Set(steps.map((step) => step.itemKey.replace(DIRECTION, '')));
  const rules = [...keys].filter((key) => key.startsWith('s:')).length;
  return { words: keys.size - rules, rules };
}

/** The headline of a plan with steps: "5 words and 1 rule". A learner counts these, and not the steps they take. */
export function planTitle({
  today,
  language,
  t,
}: Pick<PlanLinesInput, 'language' | 't'> & { today: Pick<Today, 'full'> }): string {
  const counts = countsOf(today.full.steps.filter((step) => partOf(step) !== 'make'));
  return counts.words + counts.rules === 0 ? t('oneSentence', { language }) : countText(counts, t);
}

function detailsOf(part: PlanPart, input: PlanLinesInput): string[] {
  const { t, language, explainIn, today } = input;
  if (part === 'make') return [t('oneSentence', { language })];
  const counts = countsOf(today.full.steps.filter((step) => partOf(step) === part));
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

function whyText(reason: StepReason, { steps, units, explainIn, t }: PlanLinesInput & { steps: number }): string {
  switch (reason.kind) {
    case 'due':
      return t('why.due');
    case 'missed':
      return steps === 1 ? t('why.missedOne') : t('why.missed');
    case 'origin':
      return t(`why.${reason.origin.kind}`);
    case 'rule':
      return reason.isNew ? t('why.nextRule') : t('why.course');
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
    const { steps, reasons } = parts[part];
    const why = reasons.map((reason) => whyText(reason, { ...input, steps }));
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
