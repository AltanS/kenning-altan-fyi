/** Takes an exercise out of practice from outside of a session. A session writes the same mark. */
import type { Store } from '#app/lib/store/ports';
import { liveEvents } from '#app/lib/tutor/schedule/fold';
import { learningDay } from '#app/lib/tutor/types';
import { markEvent } from '../session/review-events';

type Marks = Pick<Store, 'reviews' | 'kv'>;

export interface HiddenExercise {
  itemKey: string;
  exerciseId: string;
}

/** Resolves with the way back. */
export async function hideExercise(
  { reviews, kv }: Marks,
  { itemKey, exerciseId, now }: HiddenExercise & { now: () => number },
): Promise<() => Promise<void>> {
  const deviceId = (await kv.get('deviceId')) ?? '';
  const mark = async (kind: 'hide' | 'void', ref: string): Promise<string> => {
    const event = markEvent({ kind, itemKey, ref }, { day: learningDay(now()), deviceId, now: now() });
    await reviews.append(event);
    return event.id;
  };
  const id = await mark('hide', exerciseId);
  return async () => void (await mark('void', id));
}

/** The exercises of one rule that the learner has hidden. */
export async function hiddenIn({ reviews }: Pick<Store, 'reviews'>, itemKey: string): Promise<string[]> {
  return liveEvents(await reviews.forItem(itemKey)).flatMap((event) => (event.kind === 'hide' ? [event.ref] : []));
}
