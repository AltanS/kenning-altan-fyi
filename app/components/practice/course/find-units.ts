/** Finds the units for what a learner types: "past tense", "Vergangenheit", "dativ", or a word of the title. */
import type { Unit } from '#app/lib/tutor/types';
import { GRAMMAR_TOPICS, grammarOf, TOPIC_WORDS } from './grammar-topics';
import type { UnitRow } from './unit-states';

/** Small letters without marks, so that "falle" finds "Fälle" and "pretérito" needs no accent. */
function fold(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replaceAll(/\p{M}/gu, '')
    .replaceAll('ß', 'ss')
    .replaceAll('ı', 'i');
}

const wordsOf = (text: string): string[] => fold(text).match(/[\p{L}\p{N}]+/gu) ?? [];

/** What the unit is called: the names of its grammar, its title and the words it is about. */
function namesOf({ id, level, title, triggers }: Unit, nameOf: (key: TopicKey) => string): string {
  const { topics, words = '' } = grammarOf(id);
  const names = topics.flatMap((topic) => [TOPIC_WORDS[topic], nameOf(GRAMMAR_TOPICS[topic])]);
  return [...names, words, level, title.en, title.de, ...(triggers?.words ?? [])].join(' ');
}

const textOf = ({ goal, rule }: Unit): string => [goal.en, goal.de, rule.short.en, rule.short.de].join(' ');

export type TopicKey = (typeof GRAMMAR_TOPICS)[keyof typeof GRAMMAR_TOPICS];

export interface FindInput {
  query: string;
  /** The name of a topic as the page shows it. */
  nameOf: (key: TopicKey) => string;
}

/**
 * All units for an empty field. Otherwise the ones whose names hold the most of the typed words, so that "the past
 * tense" finds the past and not every present tense. When no name fits, the ones whose rule says all of it.
 */
export function findUnits(rows: readonly UnitRow[], { query, nameOf }: FindInput): readonly UnitRow[] {
  const typed = [...new Set(wordsOf(query))];
  if (typed.length === 0) return rows;
  const countIn = (text: string): number => {
    const words = wordsOf(text);
    return typed.filter((part) => words.some((word) => word.startsWith(part))).length;
  };
  const named = rows.map((row) => ({ row, count: countIn(namesOf(row.unit, nameOf)) }));
  const best = Math.max(0, ...named.map(({ count }) => count));
  if (best > 0) return named.flatMap(({ row, count }) => (count === best ? [row] : []));
  return rows.filter(({ unit }) => countIn(textOf(unit)) === typed.length);
}
