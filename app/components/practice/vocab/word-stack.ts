/**
 * The words of the learner in one language: what they looked up, and what they practised from the word list. The
 * Vocabulary section counts here and its sessions choose here, so a number on the page and a session never disagree.
 */
import type { Concept } from '#app/lib/dictionary/contracts';
import type { Lang } from '#app/lib/lang';
import type { LearnerItem } from '#app/lib/store/ports';
import { candidateKeys, isPractisable, recallItems } from '#app/lib/tutor/own-words/recall-items';
import { langOfKey } from '#app/lib/tutor/plan/item-key';
import { conceptStates } from '#app/lib/tutor/today/concepts';
import { conceptKey, type Card } from '#app/lib/tutor/types';
import type { LanguageContent } from '../content/language-content';
import { conceptMeaning, rowMeaning, type RowMeaning } from '../learner/word-meaning';

export type WordState = 'new' | 'due' | 'practised';

export interface StackWord {
  lemma: string;
  article: string | null;
  meaning: RowMeaning;
  /** The key under which the word is asked next. A word with a card keeps the key of its card. */
  itemKey: string;
  state: WordState;
  /** The card that comes back first. null for a new word. */
  card: Card | null;
  /** The entry of the learner. null for a word that is only in the word list. */
  row: LearnerItem | null;
  concept: Concept | null;
}

export interface WordStack {
  /** How many words were looked up or saved, also those that cannot be asked. */
  savedCount: number;
  /** The words that were looked up or saved and can be asked, the newest first. */
  own: readonly StackWord[];
  /** Words of the word list that were practised and never looked up, the newest first. */
  met: readonly StackWord[];
  /** A meaning of the word list as the learner has it. null when it was put away. */
  ofConcept: (concept: Concept) => StackWord | null;
}

export interface StackInput {
  /** Of every language. */
  rows: readonly LearnerItem[];
  cards: readonly Card[];
  content: Pick<LanguageContent, 'lang' | 'concepts' | 'conceptOf' | 'sensesOf' | 'factsOf'>;
  /** The language of the meanings. */
  glossLang: Lang;
  /** The learning day. */
  today: number;
}

const byDue = (a: Card, b: Card): number => a.dueDay - b.dueDay || (a.itemKey < b.itemKey ? -1 : 1);

function stateOf(card: Card | null, today: number): WordState {
  if (card === null) return 'new';
  return card.dueDay <= today ? 'due' : 'practised';
}

/** The entries of one word. It can be looked up in two languages of meaning, and stays one word. */
function byLemma(rows: readonly LearnerItem[]): LearnerItem[][] {
  const words = new Map<string, LearnerItem[]>();
  for (const row of rows) words.set(row.lemma, [...(words.get(row.lemma) ?? []), row]);
  return [...words.values()];
}

export function wordStack({ rows: all, cards: allCards, content, glossLang, today }: StackInput): WordStack {
  const { lang } = content;
  const rows = all.filter((row) => row.lang === lang);
  const cards = new Map(
    allCards.flatMap((card) =>
      card.kind === 'word' && langOfKey(card.itemKey) === lang ? [[card.itemKey, card] as const] : [],
    ),
  );
  const cardOf = (itemKey: string): Card | null => cards.get(itemKey) ?? null;
  const { conceptOf, leftOut } = conceptStates({ rows, cards, lang });

  const ofMeaning = new Map<string, Card[]>();
  for (const card of cards.values()) {
    const conceptId = conceptOf(card.itemKey);
    if (conceptId !== null) ofMeaning.set(conceptId, [...(ofMeaning.get(conceptId) ?? []), card]);
  }
  const cardsOf = (conceptId: string | null): readonly Card[] =>
    conceptId === null ? [] : (ofMeaning.get(conceptId) ?? []);

  /** null when the word was put away, or cannot be asked in this language of meaning. */
  const fromRow = (row: LearnerItem): StackWord | null => {
    const meaning = rowMeaning(row, { content, glossLang });
    const own = candidateKeys(row).flatMap((itemKey) => cardOf(itemKey) ?? []);
    const isPutAway =
      (row.conceptId !== null && leftOut.has(row.conceptId)) || own.some(({ status }) => status !== 'active');
    if (meaning === null || isPutAway || !isPractisable(row.lemma)) return null;
    const [card = null] = [...own, ...cardsOf(row.conceptId)].toSorted(byDue);
    const concept = row.conceptId === null ? null : content.conceptOf(row.conceptId);
    const [first] = recallItems({ row, facts: null, cardOf });
    const itemKey = card?.itemKey ?? first?.itemKey;
    if (itemKey === undefined) return null;
    const article = concept === null ? null : content.factsOf(concept.words[lang]).article;
    return { lemma: row.lemma, article, meaning, itemKey, state: stateOf(card, today), card, row, concept };
  };

  const own = byLemma(rows)
    .flatMap((entries) => {
      const words = entries.flatMap((row) => fromRow(row) ?? []);
      return words.find(({ row }) => row?.glossLang === glossLang) ?? words[0] ?? [];
    })
    .toSorted((a, b) => (b.row?.lastLookupAt ?? 0) - (a.row?.lastLookupAt ?? 0) || (a.lemma < b.lemma ? -1 : 1));
  const ownByConcept = new Map(own.flatMap((word) => (word.concept === null ? [] : [[word.concept.id, word] as const])));

  const ofConcept = (concept: Concept): StackWord | null => {
    const looked = ownByConcept.get(concept.id);
    if (looked !== undefined) return looked;
    if (leftOut.has(concept.id)) return null;
    const [card = null] = cardsOf(concept.id).toSorted(byDue);
    const word = concept.words[lang];
    return {
      lemma: word.lemma,
      article: word.article ?? null,
      meaning: conceptMeaning(concept, { lang, glossLang, text: concept.words[glossLang].lemma }),
      itemKey: card?.itemKey ?? conceptKey({ conceptId: concept.id, lang, direction: 'p' }),
      state: stateOf(card, today),
      card,
      row: null,
      concept,
    };
  };

  const met = content.concepts
    .filter(({ id }) => ofMeaning.has(id) && !ownByConcept.has(id))
    .flatMap((concept) => ofConcept(concept) ?? [])
    .toSorted((a, b) => (b.card?.lastDay ?? 0) - (a.card?.lastDay ?? 0));

  return { savedCount: new Set(rows.map(({ lemma }) => lemma)).size, own, met, ofConcept };
}

export interface StackCounts {
  saved: number;
  due: number;
  practised: number;
}

export function countStack({ savedCount, own, met }: WordStack): StackCounts {
  const words = [...own, ...met];
  return {
    saved: savedCount,
    due: words.filter(({ state }) => state === 'due').length,
    practised: words.filter(({ state }) => state !== 'new').length,
  };
}
