import type { TFunction } from 'i18next';

export interface WordsAndRules {
  words: number;
  rules: number;
}

/** "4 words and 1 rule", without the half that is zero. Four sentences on one rule count as one rule, and it says so. */
export function countText({ words, rules }: WordsAndRules, t: TFunction<'practice'>): string {
  if (words > 0 && rules > 0)
    return t('both', { words: t('words', { count: words }), rules: t('rules', { count: rules }) });
  return words > 0 ? t('words', { count: words }) : t('rules', { count: rules });
}
