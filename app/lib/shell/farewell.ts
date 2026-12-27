/**
 * What the app says to a reader who has just left their account, by a sign-out or by deleting it: that it is
 * done, and what became of the words on this device.
 *
 * THE PAGE WHERE IT HAPPENS OFTEN ENDS WITH IT, and a toast ends with its page. From `/account` the way into the
 * app is a new document (`world-guard.ts`), and a sign-out that deletes the words starts one too. Then the message
 * waits in sessionStorage for the next page of this tab, and the app layout says it there, once.
 *
 * Only the name of what happened is stored. It says nothing about whose account it was.
 */
import { z } from 'zod';

import i18n from '#app/i18n/i18n';
import { reportError } from '#app/lib/report-error';
import { withToast } from './late-toast';

const STORAGE_KEY = 'kenning.farewell';

/** Three short sentences on a page that is just being drawn. */
const READING_MS = 12_000;

const farewellSchema = z.enum([
  'signed-out',
  'signed-out-words-deleted',
  'signed-out-words-still-here',
  'account-deleted',
  'account-deleted-with-words',
  'account-deleted-words-still-here',
]);
export type Farewell = z.infer<typeof farewellSchema>;

export interface Goodbye {
  farewell: Farewell;
  /** Whether this document ends now, with everything that it has in its memory. */
  isNewDocument: boolean;
}

export function sayFarewell({ farewell, isNewDocument }: Goodbye): void {
  if (!isNewDocument) return say(farewell);
  try {
    sessionStorage.setItem(STORAGE_KEY, farewell);
  } catch (cause) {
    reportError(cause, { operation: 'farewell' });
  }
}

/** For the start of the app. Says what the page before this one has left, and forgets it. */
export function sayWaitingFarewell(): void {
  const farewell = takeFarewell();
  if (farewell !== null) say(farewell);
}

function takeFarewell(): Farewell | null {
  try {
    const waiting = sessionStorage.getItem(STORAGE_KEY);
    sessionStorage.removeItem(STORAGE_KEY);
    return farewellSchema.safeParse(waiting).data ?? null;
  } catch {
    // A browser that keeps nothing has nothing waiting.
    return null;
  }
}

/** An account that is gone does not come back, and words that are still here want something done. Both stay until the reader closes them. */
function say(farewell: Farewell): void {
  withToast((toast) => {
    switch (farewell) {
      case 'signed-out':
        return toast(i18n.t('settings:signedOutKept'), { duration: READING_MS });
      case 'signed-out-words-deleted':
        return toast(i18n.t('settings:signedOutDeleted'), { duration: READING_MS });
      case 'signed-out-words-still-here':
        return toast.error(i18n.t('settings:signOutStillHere'), { duration: Infinity });
      case 'account-deleted':
        return toast(i18n.t('account.deletedKept'), { duration: Infinity });
      case 'account-deleted-with-words':
        return toast(i18n.t('account.deletedWithWords'), { duration: Infinity });
      case 'account-deleted-words-still-here':
        return toast.error(i18n.t('account.deleteWordsFailed'), { duration: Infinity });
    }
  });
}
