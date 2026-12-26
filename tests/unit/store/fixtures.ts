/** Rows, events and a fold for the store tests. The fold is not the scheduler: it only shows what the store handed over. */
import type { AnswerEvent, Card, FoldCard, MarkEvent } from '#app/lib/tutor/types';
import type { Clock } from '#app/lib/store/clock';
import type { DocumentRow, EntryRow, LearnerItem, ListItemRow, ListRow } from '#app/lib/store/ports';

export const NOW = Date.UTC(2026, 11, 26, 12);

/** What a stamp counts in. */
export const NOW_S = NOW / 1000;

/** The clock of a device that has just heard from the server, and that is right. */
export function confirmedClock(now: () => number = () => NOW): Clock {
  return { now, isConfirmed: () => true, correct: (deviceTime) => Math.min(deviceTime, now()) };
}

export function list(id: string, name = `List ${id}`): ListRow {
  return { id, name, languagePair: 'de-tr' };
}

export function listItem(id: string, fields: Partial<ListItemRow> = {}): ListItemRow {
  return {
    id,
    listId: 'l1',
    headwordId: null,
    senseId: null,
    lemma: 'Haus',
    translationSnapshot: 'ev',
    note: '',
    from: 'de',
    to: 'tr',
    ...fields,
  };
}

export function entry(id: string, at: number): EntryRow {
  return { id, day: '2026-12-26', at, query: id, from: 'de', to: 'tr', headwordId: null, translation: 'ev' };
}

export function document(id: string, fields: Partial<DocumentRow> = {}): DocumentRow {
  return { id, kind: 'explanation', at: NOW, title: id, from: 'de', to: 'en', body: null, ...fields };
}

export function learnerItem(id: string, lang: LearnerItem['lang']): LearnerItem {
  const item = {
    id,
    lang,
    lemma: 'kapı',
    glossLang: 'de',
    gloss: 'Tür',
    glossSource: 'list',
    conceptId: null,
    source: 'looked-up',
    entryId: null,
    context: null,
    contextForm: null,
    contextGloss: null,
    addedAt: NOW,
    lookups: 1,
    lastLookupAt: NOW,
  } as const;
  return item;
}

export function answer(id: string, fields: Partial<AnswerEvent> = {}): AnswerEvent {
  return {
    id,
    itemKey: 'c:house:de:r',
    at: NOW,
    day: 100,
    deviceId: 'phone',
    kind: 'answer',
    exercise: 'recall',
    exerciseId: null,
    verdict: 'correct',
    rating: 'good',
    hintUsed: false,
    retry: false,
    ...fields,
  };
}

export function voidOf(ref: string, fields: Partial<MarkEvent> = {}): MarkEvent {
  return { id: `void-${ref}`, itemKey: 'c:house:de:r', at: NOW + 1, day: 100, deviceId: 'phone', kind: 'void', ref, ...fields };
}

/**
 * One card per item, due on the day of its last answer. `reps` counts the answers that no 'void' took back,
 * and no such answer means no card. So a test reads off the card which events the store passed in.
 */
export const countingFold: FoldCard = (itemKey, events) => {
  const taken = new Set(events.flatMap((event) => (event.kind === 'void' ? [event.ref] : [])));
  const answers = events.flatMap((event) => (event.kind === 'answer' && !taken.has(event.id) ? [event] : []));
  const [first] = answers;
  const last = answers.at(-1);
  if (first === undefined || last === undefined) return null;
  return card(itemKey, { firstDay: first.day, lastDay: last.day, dueDay: last.day, reps: answers.length, lastRating: last.rating });
};

function card(itemKey: string, fields: Partial<Card>): Card {
  return {
    itemKey,
    kind: 'word',
    status: 'active',
    firstDay: 0,
    lastDay: 0,
    dueDay: 0,
    stability: 1,
    difficulty: 5,
    reps: 0,
    lapses: 0,
    lastRating: 'good',
    ...fields,
  };
}
