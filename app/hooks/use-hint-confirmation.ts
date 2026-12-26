/**
 * Checks the signed-in hint against the account that the server names.
 *
 * IT IS THE ONLY PLACE WHERE A SERVER ANSWER WRITES THE HINT. It adopts the first
 * account, clears a pause when the SAME account signs in again, and pauses sync
 * when a DIFFERENT account signs in on a device holding someone else's data. An
 * unknown answer is skipped, because a hint cannot confirm itself.
 *
 * Both layouts with the app's chrome call it, so signing in on the way to a
 * server page counts too. It has a file of its own because a server page must
 * not load the app layout, and with it the whole store, for one effect.
 */
import { useEffect } from 'react';

import { confirmSignedInHint } from '#app/lib/auth/signed-in-hint';
import { useMe } from './use-me';

export function useHintConfirmation(): void {
  const me = useMe();
  const userId = me.status === 'known' ? (me.user?.id ?? null) : null;
  useEffect(() => {
    if (userId !== null) confirmSignedInHint(userId);
  }, [userId]);
}
