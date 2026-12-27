/**
 * What a lookup writes, and nothing else writes it: one row on the page, and for a word one row for practice.
 *
 *   a word looked up            history + items
 *   a sentence translated       history
 *   a word opened in a sentence items, with the sentence as its context
 *   a star                      favorites + items
 */
import type { TranslationResult } from '#app/lib/ai/contracts';
import type { WordAnswer } from '#app/lib/dictionary/contracts';
import { layerOf, listMeanings, type LearnerWord } from '#app/lib/page/learner-word';
import { keepMark } from '#app/lib/page/marked-meaning';
import type { Direction } from '#app/lib/page/pair';
import { entryId, localDay } from '#app/lib/store/entry-id';
import {
  favoriteId,
  learnerItemId,
  type EntryRow,
  type FavoriteRow,
  type LearnerItem,
  type PersonProfile,
  type Store,
  type Stored,
} from '#app/lib/store/ports';
import { candidateKeys, isPractisable } from '#app/lib/tutor/own-words/recall-items';
import { learningDay } from '#app/lib/tutor/types';

export interface Asked extends Direction {
  text: string;
}

async function newEntry({ text, from, to }: Asked, now: number) {
  const day = localDay(now);
  const query = text.normalize('NFC').trim();
  return { id: await entryId({ day, from, to, query }), day, at: now, query, from, to, headwordId: null };
}

/** The answer to a sentence. A result of the engine fits, and so does a text of the phrasebook. */
export interface GivenSentence extends Pick<TranslationResult, 'text' | 'pivot'> {
  engine: NonNullable<EntryRow['answeredBy']>;
}

/**
 * A better answer to the same text, from a better engine or from the phrasebook. The entry keeps its place on the page, and nothing is counted again.
 * An entry that the reader removed meanwhile stays removed.
 */
export async function improveSentence(store: Store, id: string, result: GivenSentence): Promise<void> {
  const entry = await store.rows.history.get(id);
  if (entry === null) return;
  await store.rows.history.put({
    ...entry,
    translation: result.text,
    answeredBy: result.engine,
    pivot: result.pivot?.text ?? null,
  });
}

export async function recordSentence(
  store: Store,
  asked: Asked,
  result: GivenSentence,
  now: number,
): Promise<EntryRow> {
  const entry: EntryRow = {
    ...(await newEntry(asked, now)),
    kind: 'sentence',
    translation: result.text,
    answeredBy: result.engine,
    pivot: result.pivot?.text ?? null,
  };
  await store.rows.history.put(entry);
  await store.kv.set('sentencesTranslated', ((await store.kv.get('sentencesTranslated')) ?? 0) + 1);
  return entry;
}

/** What the page shows beside the word: the best layer. Text of the reader's own file goes into `local` only. */
function answerFields(answer: WordAnswer): Pick<EntryRow, 'translation' | 'answeredBy' | 'local'> {
  const glosses = [...new Set(listMeanings(answer).map((meaning) => meaning.gloss))];
  if (glosses.length > 0) return { translation: glosses.join('; '), answeredBy: 'list' };
  const device = layerOf(answer, 'device');
  if (device !== null)
    return { translation: null, answeredBy: 'device', local: { translationSnapshot: device.translations.join(', ') } };
  const guess = layerOf(answer, 'guess');
  return guess === null ? { translation: null } : { translation: guess.text, answeredBy: guess.engine };
}

export interface WordEntryInput {
  asked: Asked;
  answer: WordAnswer;
  /** The meaning that the reader has marked for this word before. */
  marked: string | null;
  now: number;
}

export async function recordWordEntry(store: Store, input: WordEntryInput): Promise<EntryRow> {
  const { asked, answer, marked, now } = input;
  const entry: EntryRow = {
    ...(await newEntry(asked, now)),
    kind: 'word',
    headwordId: marked,
    ...answerFields(answer),
  };
  await store.rows.history.put(entry);
  return entry;
}

/** The sentence a word was opened in. `form` is the word exactly as it stands there. */
export interface WordContext {
  sentence: string;
  gloss: string | null;
  form: string;
}

export interface LearnInput {
  word: LearnerWord;
  source: LearnerItem['source'];
  entryId: string | null;
  context: WordContext | null;
  now: number;
}

/** Whether a word goes into practice by itself. Off means: only a star does that. */
export async function takesLookups(store: Store): Promise<boolean> {
  const me = await store.rows.profile.get('me');
  return me?.kind === 'person' ? (me satisfies PersonProfile).lookupsIn : true;
}

/** One row per word and meaning language. The same word on another learning day counts one more. */
export async function learnWord(
  store: Store,
  { word, source, entryId: entry, context, now }: LearnInput,
): Promise<Stored<LearnerItem> | null> {
  if (!isPractisable(word.lemma)) return null;
  const id = learnerItemId(word);
  const known = await store.rows.items.get(id);
  const isNewDay = known === null || learningDay(known.lastLookupAt) !== learningDay(now);
  // A meaning the reader picked or wrote before stays, whatever the list puts first.
  const keepsMeaning = known !== null && (known.glossSource === 'own' || known.conceptId !== null);
  const meaning = keepsMeaning ? known : word;
  const row: LearnerItem = {
    id,
    lang: word.lang,
    lemma: word.lemma,
    glossLang: word.glossLang,
    gloss: meaning.gloss,
    glossSource: meaning.glossSource,
    conceptId: meaning.conceptId,
    source: known?.source ?? source,
    entryId: entry ?? known?.entryId ?? null,
    context: context?.sentence ?? known?.context ?? null,
    contextGloss: context === null ? (known?.contextGloss ?? null) : context.gloss,
    contextForm: context?.form ?? known?.contextForm ?? null,
    addedAt: known?.addedAt ?? now,
    lookups: (known?.lookups ?? 0) + (isNewDay ? 1 : 0),
    lastLookupAt: now,
  };
  if (meaning.local !== undefined) row.local = meaning.local;
  return store.rows.items.put(row);
}

export interface PickInput {
  word: LearnerWord;
  /** The word of the meaning that stood there until now. */
  before: LearnerWord | null;
  entryId: string;
  now: number;
}

/** Only the lookup of this entry has put it into practice, and the reader has done nothing with it. */
async function isUntouched(store: Store, row: LearnerItem, entry: string): Promise<boolean> {
  if (row.source !== 'looked-up' || row.entryId !== entry || row.lookups > 1) return false;
  const star = favoriteId({ lemma: row.lemma, from: row.lang, to: row.glossLang });
  const logs = await Promise.all(candidateKeys(row).map((itemKey) => store.reviews.forItem(itemKey)));
  return logs.flat().length === 0 && (await store.rows.favorites.get(star)) === null;
}

/**
 * The reader picks another meaning. "yüz" is the face and a hundred: that is one word, so its row stays and nothing
 * is counted again. "light" is "ışık" and "hafif": those are two, so the picked one goes into practice, and the one
 * that the lookup had put there goes. The entry keeps the mark, for the next lookup.
 */
export async function pickMeaning(store: Store, { word, before, entryId: entry, now }: PickInput): Promise<void> {
  await keepMark(store, entry, word.conceptId);
  const id = learnerItemId(word);
  const known = await store.rows.items.get(id);
  if (known !== null) {
    await store.rows.items.put({
      ...known,
      gloss: word.gloss,
      glossSource: word.glossSource,
      conceptId: word.conceptId,
    });
  }
  const isIn =
    known !== null ||
    ((await takesLookups(store)) &&
      (await learnWord(store, { word, source: 'looked-up', entryId: entry, context: null, now })) !== null);
  if (!isIn || before === null || learnerItemId(before) === id) return;
  const left = await store.rows.items.get(learnerItemId(before));
  if (left !== null && (await isUntouched(store, left, entry))) await store.rows.items.remove(left.id);
}

/** Stars or unstars. The row for practice stays when a star goes: it has its own "Leave it out". */
export async function toggleStar(store: Store, input: Omit<LearnInput, 'source'>): Promise<'starred' | 'unstarred'> {
  const { word } = input;
  const id = favoriteId({ lemma: word.lemma, from: word.lang, to: word.glossLang });
  if ((await store.rows.favorites.get(id)) !== null) {
    await store.rows.favorites.remove(id);
    return 'unstarred';
  }
  const row: FavoriteRow = {
    id,
    headwordId: null,
    senseId: null,
    lemma: word.lemma,
    translationSnapshot: word.gloss,
    from: word.lang,
    to: word.glossLang,
    addedAt: input.now,
  };
  if (word.local?.gloss !== undefined) row.local = { translationSnapshot: word.local.gloss };
  await store.rows.favorites.put(row);
  if ((await store.rows.items.get(learnerItemId(word))) === null)
    await learnWord(store, { ...input, source: 'starred' });
  return 'starred';
}
