/**
 * The languages of old list items, and the practice answers that follow from them.
 *
 * A list item of the old build has no direction, and its flashcard result is a tally: so many times known,
 * so many times not. Practice needs an answer event under the key of the word, and that key holds both
 * languages. So the languages come first, then one event per tally.
 */
import { isLang, type Lang } from '#app/lib/lang';
import { legacyReviewId } from '#app/lib/sync/wire';
import { learningDay, wordKey, type FoldCard, type ReviewEvent } from '#app/lib/tutor/types';
import type { Clock } from './clock';
import type { KenningDb, Tally } from './db';
import { parseKv } from './kv-values';
import { addEvents } from './merge-rows';
import type { ListItemRow } from './ports';
import { isLive, toStoredList, type LiveRow } from './saved-row';

export interface FillLanguages {
  db: KenningDb;
  clock: Clock;
  fold: FoldCard;
  /** The language of a word on the server, by its headword id. */
  languages?: Readonly<Record<string, Lang>>;
}

/**
 * Call it inside a read-write transaction on lists, listItems, reviewState, reviews, cards and kv.
 *
 * This is no edit. The row keeps its stamp and is not sent for it, and every device fills in its own copy.
 * With a new stamp, a program would win over what the reader wrote on another device in the meantime.
 */
export async function fillLanguages({ db, clock, fold, languages = {} }: FillLanguages): Promise<void> {
  const [target, source] = await Promise.all([readValue(db, 'targetLanguage'), readValue(db, 'sourceLanguage')]);
  const lists = new Map(toStoredList(await db.rows('lists').toArray()).map((list) => [list.id, pairOf(list.languagePair)]));

  const saved = await db.rows('listItems').toArray();
  const filled = saved.flatMap((item) => {
    if (!isLive(item) || (item.from !== null && item.to !== null)) return [];
    const pair = lists.get(item.listId);
    const from = item.from ?? pair?.from ?? languages[item.headwordId ?? ''] ?? null;
    const to = item.to ?? pair?.to ?? [target, source].find((lang) => lang !== 'detect' && lang !== from) ?? null;
    // Without `from` the other side would be a guess, and a guess would never be asked about again.
    if (from === null || to === null || to === 'detect') return [];
    return [{ ...item, from, to }];
  });
  await db.rows('listItems').bulkPut(filled);
  await addEvents({ db, clock, fold, events: await eventsOfTallies(db) });
}

/** The server knows the language of these words, by headword id. */
export function headwordsWithoutLanguage(items: readonly ListItemRow[]): string[] {
  return [...new Set(items.flatMap((item) => (item.from === null && item.headwordId !== null ? [item.headwordId] : [])))];
}

async function readValue<K extends 'targetLanguage' | 'sourceLanguage'>(db: KenningDb, key: K) {
  const record = await db.kv.get(key);
  return parseKv(key, record?.value);
}

/** 'de-tr'. Every list of the last build has an empty text here. */
function pairOf(languagePair: string): { from: Lang; to: Lang } | undefined {
  const [from = '', to = ''] = languagePair.split('-');
  return isLang(from) && isLang(to) && from !== to ? { from, to } : undefined;
}

async function eventsOfTallies(db: KenningDb): Promise<ReviewEvent[]> {
  const tallies = await db.tallies().toArray();
  const items = await db.rows('listItems').bulkGet(tallies.map((tally) => tally.id));
  return tallies.flatMap((tally, index) => {
    const item = items[index];
    if (!isLive(tally) || !isLive(item) || tally.lastReviewedAt <= 0) return [];
    if (item.from === null || item.to === null) return [];
    return [eventOf({ tally, itemKey: wordKey({ lang: item.from, lemma: item.lemma, glossLang: item.to, direction: 'r' }) })];
  });
}

/** Nothing in it depends on the device that does this, so two devices make the same event. */
function eventOf({ tally, itemKey }: { tally: LiveRow<Tally>; itemKey: string }): ReviewEvent {
  const isKnown = tally.gotItCount > 0 && tally.gotItCount >= tally.stillLearningCount;
  return {
    id: legacyReviewId(tally.id),
    itemKey,
    at: tally.lastReviewedAt,
    day: learningDay(tally.lastReviewedAt, 0),
    deviceId: tally.deviceId,
    kind: 'answer',
    exercise: 'legacy',
    exerciseId: null,
    verdict: isKnown ? 'correct' : 'miss',
    rating: isKnown ? 'good' : 'again',
    hintUsed: false,
    retry: false,
  };
}
