/** Which rules of the course fit a question, and the lines of them that a model is told. */
import { RULE_WORDS } from '#app/lib/ai/tutor/rule-words';
import { unmarked } from '#app/lib/ai/tutor/marked-text';
import { plain, type ExplainLang } from '#app/lib/lang';
import type { Unit } from '#app/lib/tutor/types';

export const MOST_UNITS = 2;
/** One word of a sentence that a unit names is a hint, not a fit. */
const LEAST_SCORE = 6;
const SCORE = { named: 100, phrase: 14, word: 10, slot: 8, inSentence: 6 } as const;

const escaped = (text: string): string => text.replaceAll(/[.*+?^$()|[\]\\{}]/gu, '\\$&');

/** An ending stands after a hyphen or a quote mark: "-de" is not the word "de". */
function patternOf(entry: string): RegExp {
  const open = entry.endsWith('*');
  const body = escaped(open ? entry.slice(0, -1) : entry);
  const before = entry.startsWith('-') || entry.startsWith("'") ? '' : '(?<![\\p{L}-])';
  return new RegExp(before + body + (open ? '' : '(?![\\p{L}])'), 'u');
}

export interface FitInput {
  units: readonly Unit[];
  question: string;
  /** The units that the thing on the screen names itself: the rule of its card, the home of the error tag. */
  named: readonly string[];
  /** The slots of the forms of the question and of the sentence. */
  slots: ReadonlySet<string>;
  /** Units that the course rules find in the sentence. */
  inSentence: readonly string[];
}

export function fittingUnits({ units, question, named, slots, inSentence }: FitInput): Unit[] {
  const asked = question.toLocaleLowerCase('en');
  const scored = units.map((unit) => {
    const words = (RULE_WORDS.get(unit.id) ?? []).filter((entry) => patternOf(entry).test(asked));
    const score =
      (named.includes(unit.id) ? SCORE.named - named.indexOf(unit.id) : 0) +
      words.reduce((sum, entry) => sum + (entry.includes(' ') ? SCORE.phrase : SCORE.word), 0) +
      (unit.triggers?.slots.some((slot) => slots.has(slot)) === true ? SCORE.slot : 0) +
      (inSentence.includes(unit.id) ? SCORE.inSentence : 0);
    return { unit, score };
  });
  return scored
    .filter(({ score }) => score >= LEAST_SCORE)
    // A later unit is the more special one: two-way prepositions before the gender of a noun.
    .toSorted((a, b) => b.score - a.score || b.unit.order - a.unit.order)
    .slice(0, MOST_UNITS)
    .map(({ unit }) => unit);
}

export function ruleShortLine(unit: Unit, explainIn: ExplainLang): string {
  return 'Rule, ' + unit.title[explainIn] + ': ' + unmarked(unit.rule.short[explainIn]);
}

export function ruleTableLine(unit: Unit, explainIn: ExplainLang): string | null {
  const { table } = unit.rule;
  if (table === undefined) return null;
  const head = table.head.map((cell) => cell[explainIn]).join(' | ');
  const rows = table.rows.map((row) => row.map(plain).join(' | '));
  return 'Table of this rule (' + head + '): ' + rows.join('; ');
}

export function ruleBodyLine(unit: Unit, explainIn: ExplainLang): string {
  return 'More on ' + unit.title[explainIn] + ': ' + unmarked(unit.rule.body[explainIn]);
}

/** Words of English and German questions that a form table of another language could take for its own. */
const ASKING = new Set(
  (
    'a an and are as at be but by can die der das do does for from how i in is it its man me my no not of on or say so than that the this to use war was we what when where which who why with word you your mean means ' +
    'aber als am auch bei das dem den der die du ein eine er es ich ist man mit nicht oder sie sind und von war was wann warum wie wird wo zu kann heißt sagt man bedeutet statt'
  ).split(' '),
);

/**
 * The words of a question that may belong to the learned language: the quoted ones, and every other word of three
 * letters or more that is no plain word of a question. Only what the form table of the language knows is used.
 */
export function targetWordsOf(question: string): string {
  const quoted = [...question.matchAll(/["“„«]([^"“”„«»]+)["”“»]/gu)].map((match) => match[1] ?? '');
  const rest = question.split(/[^\p{L}]+/u).filter((word) => word.length >= 3 && !ASKING.has(word.toLocaleLowerCase('en')));
  return [...quoted, ...rest].join(' ');
}
