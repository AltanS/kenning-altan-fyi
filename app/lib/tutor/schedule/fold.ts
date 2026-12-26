import { replayMemory, type DayRating } from '#app/lib/tutor/schedule/fsrs';
import { cardKindOf, NEVER, type AnswerEvent, type Card, type FoldCard, type Rating, type ReviewEvent } from '#app/lib/tutor/types';

/**
 * One rating per item and day. A word counts its first answer. A skill counts all its first looks:
 * no miss is good, two misses that are also more than a third are again, the rest is hard.
 * So one slip in an extra exercise cannot reset a mature skill.
 */
export function foldDay(kind: Card['kind'], answers: readonly AnswerEvent[]): Rating {
  const [first] = answers;
  if (first === undefined) throw new Error('foldDay needs at least one answer');
  if (kind === 'word') return first.rating;
  const misses = answers.filter((answer) => answer.rating === 'again').length;
  if (misses >= 2 && misses * 3 > answers.length) return 'again';
  return answers.every((answer) => answer.rating === 'good') ? 'good' : 'hard';
}

/** Total order, so that any arrival order replays the same way. */
function compareEvents(a: ReviewEvent, b: ReviewEvent): number {
  if (a.day !== b.day) return a.day - b.day;
  if (a.at !== b.at) return a.at - b.at;
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}

/** The events that still count: each id once (two devices may merge a copy), without voids and what they cancel. */
export function liveEvents(events: readonly ReviewEvent[]): ReviewEvent[] {
  const byId = new Map(events.map((event) => [event.id, event]));
  const voids = new Map<string, string[]>();
  for (const event of byId.values()) {
    if (event.kind !== 'void') continue;
    voids.set(event.ref, [...(voids.get(event.ref) ?? []), event.id]);
  }
  // A void that is voided itself cancels nothing. The path stops two voids that name each other.
  const isCancelled = (id: string, path: ReadonlySet<string>): boolean =>
    (voids.get(id) ?? []).some((voidId) => !path.has(voidId) && !isCancelled(voidId, new Set([...path, voidId])));
  return [...byId.values()].filter((event) => event.kind !== 'void' && !isCancelled(event.id, new Set([event.id]))).toSorted(compareEvents);
}

/** Only a hide of the item itself hides the card. A hide of one broken exercise does not. */
function statusOf(itemKey: string, live: readonly ReviewEvent[]): Card['status'] {
  if (live.some((event) => event.kind === 'hide' && event.ref === itemKey)) return 'hidden';
  if (live.some((event) => event.kind === 'known')) return 'known';
  return 'active';
}

function ratingsByDay(kind: Card['kind'], live: readonly ReviewEvent[]): DayRating[] {
  const days = new Map<number, AnswerEvent[]>();
  for (const event of live) {
    if (event.kind !== 'answer' || event.retry) continue;
    const answers = days.get(event.day) ?? [];
    answers.push(event);
    days.set(event.day, answers);
  }
  return [...days].map(([day, answers]) => ({ day, rating: foldDay(kind, answers) }));
}

/** Rebuilds one card from all events of its item. Pure: same events, same card, on every device. */
export const foldCard: FoldCard = (itemKey, events) => {
  const kind = cardKindOf(itemKey);
  const live = liveEvents(events.filter((event) => event.itemKey === itemKey));
  const status = statusOf(itemKey, live);
  const ratings = ratingsByDay(kind, live);
  // A card that is put away exists even before the first answer, so the planner never offers it.
  const days = status === 'active' ? ratings.map((entry) => entry.day) : live.map((event) => event.day);
  const firstDay = days[0];
  const lastDay = days.at(-1);
  if (firstDay === undefined || lastDay === undefined) return null;
  const memory = replayMemory(kind, ratings);
  return {
    itemKey,
    kind,
    status,
    firstDay,
    lastDay,
    lastRating: ratings.at(-1)?.rating ?? 'good',
    ...memory,
    dueDay: status === 'active' ? memory.dueDay : NEVER,
  };
};
