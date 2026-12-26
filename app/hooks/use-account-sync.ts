/**
 * Keeps this device's data in step with the account, for as long as a screen
 * that reads the local store is open.
 *
 * TWO LAYOUTS CALL IT: `_app` and `_doc.screens`, the chrome of the old screens
 * that a server still renders. The doors and the legal pages read nothing local
 * and do not.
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
 * ── THE TWO EFFECTS AFTER IT, IN THIS ORDER ──────────────────────────────
 *
 * 1. CONFIRM. When the server names a user, that answer is checked against the
 *    signed-in hint (`confirmSignedInHint`). It is the only place the hint is
 *    written from a server answer: it adopts the first account, clears a pause
 *    when the SAME account signs in again, and pauses sync when a DIFFERENT
 *    account signs in on a device holding someone else's data. An unknown answer
 *    is skipped, because a hint cannot confirm itself.
 *
 * 2. SESSION. The sync session is installed from `decideSyncSession`, the one
 *    function that weighs the answer, the connectivity flag and the hint. It
 *    runs again whenever the decision changes, so a fresh sign-in pulls
 *    immediately and a pause or a sign-out drops the session. An unchanged user
 *    is left alone, since installing the same session twice starts a second sync.
 *
 * The hint is read through `useSignedInHint`, so a pause the scheduler writes
 * renders the layout again and the decision changes in the same tick. Nothing
 * here clears the hint: an expired session pauses sync and keeps the data. Only
 * a deliberate sign-out clears it (`app/lib/auth/signed-in-hint.ts`).
 *
 * A DEAD SESSION IS NOT INFERRED FROM AN ANSWER THAT NAMES NOBODY. The pause
 * comes from the server refusing a sync request.
 */
import { useEffect } from 'react';

import { useIsOffline } from '#app/hooks/use-is-offline';
import { useMe } from '#app/hooks/use-me';
import { useSignedInHint } from '#app/hooks/use-signed-in-hint';
import { confirmSignedInHint } from '#app/lib/auth/signed-in-hint';
import { startSyncScheduler } from '#app/lib/sync/scheduler';
import { decideSyncSession } from '#app/lib/sync/sync-decision';
import { clearSyncSession, getSyncSession, setSyncSession } from '#app/lib/sync/sync-session';

export function useAccountSync(): void {
  const me = useMe();
  const hint = useSignedInHint();
  const isOnline = !useIsOffline();
  const namedUserId = me.status === 'known' ? (me.user?.id ?? null) : null;
  const decision = decideSyncSession({ rootUserId: namedUserId, isOnline, hint });
  const syncUserId = decision.kind === 'sync' ? decision.userId : null;

  useEffect(() => startSyncScheduler(), []);

  useEffect(() => {
    if (namedUserId !== null) confirmSignedInHint(namedUserId);
  }, [namedUserId]);

  useEffect(() => {
    if (syncUserId === null) {
      clearSyncSession();
      return;
    }
    if (getSyncSession()?.userId === syncUserId) return;
    setSyncSession({ userId: syncUserId });
  }, [syncUserId]);
}
