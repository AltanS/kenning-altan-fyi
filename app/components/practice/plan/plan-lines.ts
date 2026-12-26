/**
 * The lines of the plan card, in words. The planner merges reasons of one kind, so every sentence here
 * holds for the whole group: no weekday, no single word. No due word is ever named, because reading the
 * answers first would spoil the recall.
 */
import type { TFunction } from 'i18next';

import type { ExplainLang } from '#app/lib/lang';
import { partOf, type PlanPart, type StepReason, type Today, type Unit } from '#app/lib/tutor/types';

export interface PlanLineText {
  part: PlanPart;
  title: string;
  /** What is in it: "4 words and 1 rule". */
  details: string[];
  /** Why it is there, one or two short sentences. */
  why: string[];
  /** The unit whose rule is new today, for "Read the rule first". */
  newUnit: Unit | null;
}

export interface PlanLinesInput {
  today: Pick<Today, 'card' | 'full'>;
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

interface Counts {
  words: number;
  rules: number;
}

function countsOf(part: PlanPart, { today }: PlanLinesInput): Counts {
  const keys = new Set(today.full.steps.filter((step) => partOf(step) === part).map((step) => step.itemKey));
  const rules = [...keys].filter((key) => key.startsWith('s:')).length;
  return { words: keys.size - rules, rules };
}

function detailsOf(part: PlanPart, input: PlanLinesInput): string[] {
  const { t, language, explainIn } = input;
  if (part === 'make') return [t('oneSentence', { language })];
  const { words, rules } = countsOf(part, input);
  if (part === 'new') {
    const unit = newUnitOf(input);
    return [
      ...(unit === null ? [] : [unit.title[explainIn]]),
      ...(words === 0 ? [] : [t('newWords', { count: words })]),
    ];
  }
  if (words > 0 && rules > 0)
    return [t('both', { words: t('words', { count: words }), rules: t('rules', { count: rules }) })];
  return [words > 0 ? t('words', { count: words }) : t('rules', { count: rules })];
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
      why: [...new Set(why)].slice(0, MAX_REASONS),
      newUnit: part === 'new' ? newUnitOf(input) : null,
    };
  });
}
