/**
 * Whether the reader has once tapped a word of a translated sentence on this device. Until then a line under the
 * sentence says that its words can be tapped.
 *
 * IT IS ONLY A HINT. When it cannot be read or written, the word opens all the same, and the line stays away.
 */
import { reportError } from '#app/lib/report-error';
import type { Store } from '#app/lib/store/ports';

type Kept = Pick<Store, 'kv'>;

/** Only store calls, so a live query can hold it. */
export async function hasTappedWord({ kv }: Kept): Promise<boolean> {
  try {
    return (await kv.get('wordTapped')) ?? false;
  } catch (cause) {
    reportError(cause, { operation: 'read-word-tapped' });
    return true;
  }
}

export async function keepWordTapped({ kv }: Kept): Promise<void> {
  try {
    if ((await kv.get('wordTapped')) !== true) await kv.set('wordTapped', true);
  } catch (cause) {
    reportError(cause, { operation: 'keep-word-tapped' });
  }
}
