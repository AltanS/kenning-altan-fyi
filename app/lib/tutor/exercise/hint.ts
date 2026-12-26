import type { ExplainLang } from '#app/lib/lang';
import type { Unit } from '#app/lib/tutor/types';

export interface WordHint {
  firstLetter: string;
  /** Letters of the word, spaces not counted. */
  length: number;
}

/** The hint for a word: how it starts and how long it is. Takes the word without its article. */
export function wordHint(word: string): WordHint {
  const letters = Array.from(word.normalize('NFC').replace(/\s/gu, ''));
  const [first] = letters;
  if (first === undefined) throw new Error('A hint needs a word');
  return { firstLetter: first, length: letters.length };
}

/** The hint for grammar is the short rule of the unit. */
export function ruleHint(unit: Unit, explainIn: ExplainLang): string {
  return unit.rule.short[explainIn];
}
