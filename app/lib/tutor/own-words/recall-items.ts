import type { LearnerItem } from '#app/lib/store/ports';
import { gapFromContext } from '#app/lib/tutor/own-words/context-gap';
import { conceptKey, SAFE_STABILITY_DAYS, wordKey, type Card, type Direction, type GapItem, type RecallKey } from '#app/lib/tutor/types';

const MAX_WORDS = 4;
const MAX_CHARACTERS = 40;

/** A word or a short expression. Longer texts stay in Saved and are not scheduled. */
export function isPractisable(lemma: string): boolean {
  const text = lemma.trim();
  return text !== '' && (text.split(/\s+/u).length <= MAX_WORDS || text.length <= MAX_CHARACTERS);
}

/** What the word list knows about a word. An own word outside the list has none of it. */
export type WordFacts = Pick<RecallKey, 'gender' | 'article' | 'also' | 'near' | 'alsoKeys'>;

const NO_FACTS: WordFacts = { gender: null, article: null, also: [], near: [] };

export interface RecallItem {
  itemKey: string;
  direction: Direction;
  /** 'r' is a flip card, 'p' is typed. The learner may switch a typed card to flip. */
  mode: 'flip' | 'typed';
  gloss: string;
  /** The meaning came from the translation engine, and the card says so. */
  isMachineGuess: boolean;
  key: RecallKey;
  /** The sentence the word was opened in, as an open gap. null when none can be cut. */
  gap: GapItem | null;
}

/** Every key a row can be stored under, to read its cards in one go. */
export function candidateKeys(row: LearnerItem): string[] {
  return (['r', 'p'] as const).flatMap((direction) => {
    const own = wordKey({ lang: row.lang, lemma: row.lemma, glossLang: row.glossLang, direction });
    return row.conceptId === null ? [own] : [own, conceptKey({ conceptId: row.conceptId, lang: row.lang, direction })];
  });
}

export interface RecallInput {
  row: LearnerItem;
  facts: WordFacts | null;
  /** The card of an item key, null when the item has none yet. */
  cardOf: (itemKey: string) => Card | null;
}

/** A concept key when the meaning is in the word list, unless the word already has history under its own key. */
function keyFor({ row, direction, cardOf }: { row: LearnerItem; direction: Direction; cardOf: RecallInput['cardOf'] }): string {
  const own = wordKey({ lang: row.lang, lemma: row.lemma, glossLang: row.glossLang, direction });
  if (row.conceptId === null || cardOf(own) !== null) return own;
  return conceptKey({ conceptId: row.conceptId, lang: row.lang, direction });
}

/**
 * How a row of the learner becomes recall items: one card, see the word and recall the meaning.
 * The second direction, produce the word, joins when the first is stable.
 */
export function recallItems({ row, facts, cardOf }: RecallInput): RecallItem[] {
  if (!isPractisable(row.lemma)) return [];
  const { gender, article, also, near, alsoKeys } = facts ?? NO_FACTS;
  const recognise = keyFor({ row, direction: 'r', cardOf });
  const produce = keyFor({ row, direction: 'p', cardOf });
  // A meaning is the whole prompt of 'p', so without one there is nothing to ask.
  const canProduce = row.gloss !== '' && (cardOf(produce) !== null || (cardOf(recognise)?.stability ?? 0) >= SAFE_STABILITY_DAYS);
  const directions: Direction[] = canProduce ? ['r', 'p'] : ['r'];
  return directions.map((direction) => ({
    itemKey: direction === 'r' ? recognise : produce,
    direction,
    mode: direction === 'r' ? 'flip' : 'typed',
    gloss: row.gloss,
    isMachineGuess: row.glossSource === 'guess',
    key: { lemma: row.lemma, gender, article, also, near, alsoKeys },
    gap: gapFromContext(row),
  }));
}
