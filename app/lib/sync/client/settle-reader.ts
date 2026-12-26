/**
 * What this device does once the server has said who is signed in. Without an answer, so also without a
 * network, it does nothing: offline is not signed out.
 *
 * A user: the page goes to the database of that account. A deleted account: its words stay here and belong to
 * nobody from then on, and the reader is told so once (gone-account.ts). Nobody: the session is over, and the hint has to say so, because every screen that
 * names the reader follows it (app/hooks/use-effective-user-id.ts).
 */
import { pauseEndedSession } from '#app/lib/sync/session-pause';
import { forgetAccountGone, tellAccountGone } from './gone-account';
import { keepDataWithoutAccount } from './keep-data-without-account';
import { openAccount, type OpenAccountOptions } from './open-account';

export interface ServerAnswer extends Pick<OpenAccountOptions, 'onTakenOver'> {
  /** False until the server has answered. */
  isKnown: boolean;
  /** null: nobody is signed in. */
  userId: number | null;
  /** The account of this session, when it was deleted on another device. */
  goneUserId: number | null;
}

export async function settleReader({ isKnown, userId, goneUserId, onTakenOver }: ServerAnswer): Promise<void> {
  if (!isKnown) return;
  if (userId !== null) {
    // About the words of a deleted account this reader is asked (app/components/left-over-notice.tsx).
    forgetAccountGone();
    // When it fails, the hint still holds sync back from the wrong account.
    await openAccount({ userId, onTakenOver });
    return;
  }
  if (goneUserId !== null) {
    // When it fails, the next page hears the same answer.
    if (await keepDataWithoutAccount({ userId: goneUserId })) tellAccountGone();
    return;
  }
  await pauseEndedSession();
}
