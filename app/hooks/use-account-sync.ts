/**
 * Keeps this device's data in step with the account, for as long as a screen
 * that reads the local store is open.
 *
 * TWO LAYOUTS CALL IT, `_app` and `_doc.screens`, the chrome of the pages that a
 * server writes. The doors and the legal pages read nothing local and do not.
 * Both call `useHintConfirmation` first, so a fresh sign-in has
 * settled whose data this device holds before the session below is decided.
 *
 * IT COSTS A SIGNED-OUT READER NOTHING. `startSyncScheduler` checks for a sync
 * session at every trigger, so without an account it issues no request. That is
 * the rule this product is built on: an account is a choice, and no screen may
 * need one.
 *
 * The scheduler effect has an EMPTY dependency list on purpose. Anything that
 * changes per navigation would tear the listeners down and rebuild them on every
 * route change, which turns a debounced burst of edits into a queue of
 * half-settled ones.
 *
 * THE SESSION is installed from `decideSyncSession`, the one function that weighs
 * the server's answer, the connectivity flag and the hint. The effect runs again
 * whenever the decision changes, so a fresh sign-in pulls immediately and a pause
 * or a sign-out drops the session. An unchanged user is left alone, since
 * installing the same session twice starts a second sync.
 *
 * The hint is read through `useSignedInHint`, so a pause the scheduler writes
 * renders the layout again and the decision changes in the same tick. Nothing
 * here clears the hint: an expired session pauses sync and keeps the data. Only
 * a deliberate sign-out clears it (`app/lib/auth/signed-in-hint.ts`).
 *
 * A SIGN-OUT WITHOUT A NETWORK IS OWED (`owed-sign-out.ts`). It is
 * settled here, before the reader can sign in again, and no sync runs until then.
 * A page that a server wrote for the old session loads its data again after it.
 *
 * AN ANSWER THAT NAMES NOBODY PAUSES SYNC TOO. No request would be refused then,
 * because none starts without a name, so `useHintConfirmation` writes the pause.
 *
 * A SESSION CAN END WHILE THE PAGE IS OPEN. Opening Settings, the account or the
 * notebook asks the server like coming back to the tab does (`scheduler.ts`), and
 * the refusal draws the ribbon. A page that a server wrote for the ended session
 * loads its data again then too, or `/account` would go on naming the reader.
 */
import { useEffect, useRef } from 'react';
import { useLocation, useRevalidator } from 'react-router';

import { useIsOffline } from '#app/hooks/use-is-offline';
import { useMe } from '#app/hooks/use-me';
import { useSignedInHint } from '#app/hooks/use-signed-in-hint';
import { showsAccount } from '#app/lib/sync/account-screens';
import { watchOwedSignOut } from '#app/lib/sync/client/owed-sign-out';
import { countAsVisit, startSyncScheduler } from '#app/lib/sync/scheduler';
import { decideSyncSession } from '#app/lib/sync/sync-decision';
import { clearSyncSession, getSyncSession, setSyncSession } from '#app/lib/sync/sync-session';

export function useAccountSync(): void {
  const me = useMe();
  const hint = useSignedInHint();
  const isOnline = !useIsOffline();
  const rootUserId = me.status === 'known' ? (me.user?.id ?? null) : null;
  const decision = decideSyncSession({ rootUserId, isOnline, hint });
  const syncUserId = decision.kind === 'sync' ? decision.userId : null;

  const hasEnded = hint?.pause?.reason === 'expired';
  const wasOpen = useRef(false);

  const { revalidate } = useRevalidator();
  const { pathname } = useLocation();

  useEffect(() => watchOwedSignOut({ onSignedOut: () => void revalidate() }), [revalidate]);
  useEffect(() => startSyncScheduler(), []);
  // After the scheduler, so that it is there on the first screen.
  useEffect(() => {
    if (showsAccount(pathname)) countAsVisit();
  }, [pathname]);

  useEffect(() => {
    if (hasEnded && wasOpen.current) void revalidate();
    wasOpen.current = hint !== null && !hasEnded;
  }, [hint, hasEnded, revalidate]);

  useEffect(() => {
    if (syncUserId === null) {
      clearSyncSession();
      return;
    }
    if (getSyncSession()?.userId === syncUserId) return;
    setSyncSession({ userId: syncUserId });
  }, [syncUserId]);
}
