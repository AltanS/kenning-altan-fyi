/** The course rules a sentence is an example of. Read from the form tables, never from a model. */
import type { Lexicon } from '#app/lib/dictionary/lexicon';
import type { Lang } from '#app/lib/lang';
import { lineTokens } from '#app/lib/page/tokens';
import type { Unit } from '#app/lib/tutor/types';

/** More than this is a grammar lesson and not a hint. */
const MOST_RULES = 3;

export interface RulesInLineInput {
  text: string;
  lang: Lang;
  lexicon: Lexicon;
  units: readonly Unit[];
}

/** A form that can be two things names no rule here: the line has room for one claim, and it must be true. */
export function rulesInLine({ text, lang, lexicon, units }: RulesInLineInput): Unit[] {
  const found = lineTokens(text).flatMap(({ word }) => {
    if (word === '') return [];
    const byWord = units.filter((unit) =>
      unit.triggers?.words.some((trigger) => trigger.toLocaleLowerCase(lang) === word.toLocaleLowerCase(lang)),
    );
    const slots = new Set(lexicon.forms(word, lang).map((form) => form.slot));
    const [slot] = slots;
    const bySlot =
      slots.size === 1 && slot !== undefined ? units.filter((unit) => unit.triggers?.slots.includes(slot)) : [];
    return byWord.concat(bySlot);
  });
  return [...new Set(found)].slice(0, MOST_RULES);
}
