/**
 * Brings the page to the database of the account that the server names.
 *
 * The first account takes over what a guest wrote here, and the SAME account goes on with it.
 * For a DIFFERENT one the page loads again, on that account's own database. An
 * unknown answer is skipped: nobody has said who is signed in.
 *
 * WHEN THE SERVER SAYS THAT THE ACCOUNT IS GONE, because its owner deleted it on
 * another device, the words of it stay here and belong to nobody from then on.
 *
 * Both layouts with the app's chrome call it, so signing in on the way to a
 * server page counts too. It has a file of its own because a server page must
 * not load the app layout for one effect.
 */
import { useEffect } from 'react';

import { reportError } from '#app/lib/report-error';
import { keepDataWithoutAccount } from '#app/lib/sync/client/keep-data-without-account';
import { openAccount } from '#app/lib/sync/client/open-account';
import { useMe } from './use-me';

export function useHintConfirmation(): void {
  const me = useMe();
  const userId = me.status === 'known' ? (me.user?.id ?? null) : null;
  const goneUserId = me.status === 'known' ? (me.goneUserId ?? null) : null;

  useEffect(() => {
    if (userId === null) return;
    // When it fails, the hint still holds sync back from the wrong account.
    openAccount({ userId }).catch((cause: unknown) => reportError(cause, { operation: 'open-account' }));
  }, [userId]);

  useEffect(() => {
    if (goneUserId === null) return;
    // When it fails, the next page hears the same answer.
    keepDataWithoutAccount({ userId: goneUserId }).catch((cause: unknown) => reportError(cause, { operation: 'gone-account' }));
  }, [goneUserId]);
}
