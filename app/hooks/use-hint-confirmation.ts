/**
 * Brings the page to the database of the account that the server names.
 *
 * The first account takes over what is here, and the SAME account goes on with it.
 * For a DIFFERENT one the page loads again, on that account's own database. An
 * unknown answer is skipped: nobody has said who is signed in.
 *
 * Both layouts with the app's chrome call it, so signing in on the way to a
 * server page counts too. It has a file of its own because a server page must
 * not load the app layout for one effect.
 */
import { useEffect } from 'react';

import { reportError } from '#app/lib/report-error';
import { openAccount } from '#app/lib/sync/client/open-account';
import { useMe } from './use-me';

export function useHintConfirmation(): void {
  const me = useMe();
  const userId = me.status === 'known' ? (me.user?.id ?? null) : null;
  useEffect(() => {
    if (userId === null) return;
    // When it fails, the hint still holds sync back from the wrong account.
    openAccount({ userId }).catch((cause: unknown) => reportError(cause, { operation: 'open-account' }));
  }, [userId]);
}
