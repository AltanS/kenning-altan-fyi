/**
 * The sessions of the Vocabulary section: the words of the learner, or the words of one topic. They ask under the same
 * keys as the plan, so an answer here moves the same card.
 */
import type { TopicId } from '#app/lib/dictionary/contracts';
import { MAX_NEW_WORDS } from '#app/lib/tutor/plan/budget';
import { reasonOf } from '#app/lib/tutor/plan/reason';
import type { ItemOrigin, Step } from '#app/lib/tutor/types';
import type { LanguageContent } from '../content/language-content';
import type { StackWord, WordStack } from '../vocab/word-stack';
import type { ReasonOfStep } from './resolve-step';

export type WordRequest = { kind: 'vocab' } | { kind: 'topic'; topicId: TopicId };

export interface WordRound {
  steps: readonly Step[];
  reasonOf: ReasonOfStep;
  /** True when words are left that were not asked today. */
  hasMore: boolean;
}

export interface WordRoundInput {
  stack: WordStack;
  concepts: LanguageContent['concepts'];
  /** The learning day. */
  today: number;
}

/** Cards of one round. A new word takes two of them: it is met, and then asked. */
const VOCAB_CARDS = 12;
const TOPIC_CARDS = 10;
/** In a topic, so that words that are due leave room for new ones. */
const TOPIC_DUE_FIRST = 6;
/** With fewer own words than this, the word list helps out. */
const FEW_OWN_WORDS = 6;
/** So many new words are met in a row before they are asked. */
const MET_IN_A_ROW = 3;

interface Pool {
  words: readonly StackWord[];
  cards: number;
  dueFirst: number;
  today: number;
}

interface Picked {
  fresh: StackWord[];
  known: StackWord[];
  hasMore: boolean;
}

const dueDayOf = ({ card }: StackWord): number => card?.dueDay ?? 0;
const lastDayOf = ({ card }: StackWord): number => card?.lastDay ?? 0;

/** What is due, then new words, then the words that rest longest. A word of today comes only when nothing else is left. */
function pick({ words: all, cards, dueFirst, today }: Pool): Picked {
  // Two entries can stand for one meaning, and then they share its key. The first of them keeps its place.
  const firstAt = new Map(all.map(({ itemKey }, at) => [itemKey, at] as const).toReversed());
  const words = all.filter(({ itemKey }, at) => firstAt.get(itemKey) === at);
  const due = words.filter(({ state }) => state === 'due').toSorted((a, b) => dueDayOf(a) - dueDayOf(b));
  const rested = words.filter(({ state }) => state === 'practised').toSorted((a, b) => lastDayOf(a) - lastDayOf(b));
  const waiting = rested.filter((word) => lastDayOf(word) < today);
  const isNew = words.filter(({ state }) => state === 'new');

  const first = due.slice(0, dueFirst);
  const fresh = isNew.slice(0, Math.min(MAX_NEW_WORDS, Math.floor((cards - first.length) / 2)));
  const room = cards - first.length - 2 * fresh.length;
  const known = [...first, ...[...due.slice(dueFirst), ...waiting].slice(0, room)];
  const asked = fresh.length + known.length;
  if (asked === 0) return { fresh, known: rested.slice(0, cards), hasMore: false };
  return { fresh, known, hasMore: due.length + isNew.length + waiting.length > asked };
}

const meet = ({ itemKey }: StackWord): Step => ({ kind: 'meet-word', itemKey });
const ask = ({ itemKey }: StackWord): Step => ({ kind: 'first-recall', itemKey });

/** In rows of nearly the same length, so that no word is asked right after it was met. */
function inRows(words: readonly StackWord[]): StackWord[][] {
  const count = Math.ceil(words.length / MET_IN_A_ROW);
  const size = Math.ceil(words.length / Math.max(1, count));
  return Array.from({ length: count }, (_, row) => words.slice(row * size, (row + 1) * size));
}

function stepsOf({ fresh, known }: Picked): Step[] {
  const reviews = known.map(({ itemKey }): Step => ({ kind: 'review-word', itemKey }));
  const [only] = fresh;
  // One new word alone would be asked at once. The words that are known already stand between.
  if (only !== undefined && fresh.length === 1) return [meet(only), ...reviews, ask(only)];
  return [...reviews, ...inRows(fresh).flatMap((row) => row.map(meet).concat(row.map(ask)))];
}

function originOf({ row, concept }: StackWord): ItemOrigin | null {
  if (row === null) return concept === null ? null : { kind: 'topic', topic: concept.topic };
  const { source, entryId } = row;
  if (source === 'starred' || source === 'list' || source === 'room') return { kind: source };
  return { kind: 'page', entryId, day: null };
}

/** The words of the word list in the order of the plan: "hello" and "please" first, and the easy ones before the rest. */
function listWords({ stack, concepts }: WordRoundInput): StackWord[] {
  const easyFirst = concepts.toSorted((a, b) => a.band - b.band);
  return [
    ...easyFirst.filter(({ topic }) => topic === 'first-words'),
    ...easyFirst.filter(({ topic }) => topic !== 'first-words'),
  ].flatMap((concept) => stack.ofConcept(concept) ?? []);
}

function poolOf(request: WordRequest, input: WordRoundInput): Pool {
  const { stack, today } = input;
  if (request.kind === 'topic') {
    const words = listWords(input).filter(({ concept }) => concept?.topic === request.topicId);
    return { words, cards: TOPIC_CARDS, dueFirst: TOPIC_DUE_FIRST, today };
  }
  const { own, met } = stack;
  const words = own.length < FEW_OWN_WORDS ? [...own, ...met, ...listWords(input)] : [...own, ...met];
  return { words, cards: VOCAB_CARDS, dueFirst: VOCAB_CARDS, today };
}

export function wordRound(request: WordRequest, input: WordRoundInput): WordRound {
  const picked = pick(poolOf(request, input));
  const words = new Map([...picked.known, ...picked.fresh].map((word) => [word.itemKey, word]));
  return {
    steps: stepsOf(picked),
    reasonOf: (step) => {
      const word = words.get(step.itemKey);
      if (word === undefined) return null;
      const origin = word.state === 'due' ? null : originOf(word);
      return reasonOf(step, { card: word.card, origin, lookups: word.row?.lookups ?? 0 });
    },
    hasMore: picked.hasMore,
  };
}
