import type { TFunction } from 'i18next';

import { cardKindOf, partOf, type SessionPlan, type Step } from '#app/lib/tutor/types';

export interface WordsAndRules {
  words: number;
  rules: number;
}

/** The end of the key of a word that says in which direction it is asked. */
const DIRECTION = /:[rp]$/u;

/** Only a word has directions. A part of an own course may be called "r", and that is its name. */
const thingOf = ({ itemKey }: Step): string =>
  cardKindOf(itemKey) === 'word' ? itemKey.replace(DIRECTION, '') : itemKey;

/** What the steps are about. A word that is met and then asked is one word, a rule with four exercises is one rule. */
export function countSteps(steps: readonly Step[]): WordsAndRules {
  const keys = new Set(steps.map(thingOf));
  const rules = [...keys].filter((key) => cardKindOf(key) === 'skill').length;
  return { words: keys.size - rules, rules };
}

/** What a day holds. The sentence at the end is no word and no rule. */
export function countPlan({ steps }: Pick<SessionPlan, 'steps'>): WordsAndRules {
  return countSteps(steps.filter((step) => partOf(step) !== 'make'));
}

/** "4 words and 1 rule", without the half that is zero. Four sentences on one rule count as one rule, and it says so. */
export function countText({ words, rules }: WordsAndRules, t: TFunction<'practice'>): string {
  if (words > 0 && rules > 0)
    return t('both', { words: t('words', { count: words }), rules: t('rules', { count: rules }) });
  return words > 0 ? t('words', { count: words }) : t('rules', { count: rules });
}
