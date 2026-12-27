/**
 * The meaning of a word that the reader has marked. It holds for the word and the direction until they mark another
 * one: at a new lookup, after a reload, and on their other devices.
 *
 * THE ENTRY KNOWS IT. An entry is a text in a direction, so the mark stands there: `headwordId` names the concept of
 * the word list. Every new lookup of the text takes it along, so the entry that was written last has the last mark.
 *
 * The rows for practice cannot say it. "light" is "ışık" and "hafif", two words with a row each, and either can be
 * there for another reason. Only for a typed word of the studied language the row is asked first: "yüz" has one row
 * for the face and a hundred, and the meaning on it is the one that practice asks for.
 */
import type { WordAnswer } from '#app/lib/dictionary/contracts';
import { listKey } from '#app/lib/dictionary/lexicon';
import type { Lang } from '#app/lib/lang';
import { listMeanings } from '#app/lib/page/learner-word';
import { learnerItemId, type Store } from '#app/lib/store/ports';

export interface MarkedInput {
  answer: WordAnswer;
  /** The language the reader studies: one of the two of the answer. */
  studied: Lang;
}

/** The concept of the marked meaning. null when none is marked, or when there is only one. */
export async function markedMeaning(store: Store, { answer, studied }: MarkedInput): Promise<string | null> {
  const { surface, lang, into } = answer;
  const meanings = listMeanings(answer);
  const [first] = meanings;
  if (first === undefined || meanings.length === 1) return null;
  const meaningOf = (conceptId: string | null) => meanings.find((meaning) => meaning.conceptId === conceptId);

  const word = listKey(surface, lang);
  const entries = await store.rows.history.list();
  const [newest] = entries
    .filter((entry) => entry.from === lang && entry.to === into && meaningOf(entry.headwordId) !== undefined)
    .filter((entry) => listKey(entry.query, lang) === word)
    // The time and not the lamport: without a time from the server that one only counts the edits of its own row.
    .toSorted((a, b) => b.updatedAt - a.updatedAt);
  const onEntry = meaningOf(newest?.headwordId ?? null);
  if (studied !== lang) return onEntry?.conceptId ?? null;

  const { lemma } = onEntry ?? first;
  const row = await store.rows.items.get(learnerItemId({ lang, lemma, glossLang: into }));
  return (meaningOf(row?.conceptId ?? null) ?? onEntry)?.conceptId ?? null;
}

/** An entry that was deleted meanwhile stays deleted. */
export async function keepMark(store: Store, entryId: string, conceptId: string | null): Promise<void> {
  const entry = await store.rows.history.get(entryId);
  if (entry !== null) await store.rows.history.put({ ...entry, headwordId: conceptId });
}
