/**
 * What was done of a day, as it travels between devices: the answers, and a mark for each line that leaves
 * no answer. Everything else about the day is worked out from the rows.
 *
 * SUCH A MARK IS A VOID OF NOTHING. Its `ref` names no event, so it takes nothing back: the server takes it,
 * the fold makes no card from it, and a build that does not know it goes on as before.
 */
import type { Lang } from '#app/lib/lang';
import { skillKey, type AnswerEvent, type MarkEvent, type ReviewEvent } from '#app/lib/tutor/types';

/**
 * A card of a new word or of a rule was read. 'short' and 'more' go with the first line of a round: the learner chose
 * "only a few minutes", or began another round after the day was done.
 */
export type PassKind = 'meet-word' | 'rule' | 'short' | 'more';

export const passRef = (kind: PassKind): string => `passed:${kind}`;

/** The marks of a round stand for no item, only for the language. */
export const roundKey = (lang: Lang): string => skillKey(lang, '~round');

/** True for a mark with this meaning. */
export const isPassOf = (kind: PassKind, fact: DayFact): boolean => fact.kind !== 'answer' && fact.ref === passRef(kind);

export type DayFact = AnswerEvent | MarkEvent;

const isPass = (event: ReviewEvent): event is MarkEvent => event.kind === 'void' && event.ref.startsWith('passed:');

/** Oldest first, the same order on every device. */
export function factsOfDay({ answered, events, day }: { answered: readonly AnswerEvent[]; events: readonly ReviewEvent[]; day: number }): DayFact[] {
  const passes = events.filter(isPass).filter((event) => event.day === day);
  const byId = new Map([...answered, ...passes].map((fact) => [fact.id, fact]));
  return [...byId.values()].toSorted((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
}
