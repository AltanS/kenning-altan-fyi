/**
 * use-effective-user-id.ts, "is somebody signed in?" for the controls that only
 * need to DRAW, answered the same way everywhere.
 *
 * THE PROBLEM. The page paints before it knows who is signed in, and offline it
 * never learns it: `GET /api/me` names the user, and no server is there to ask.
 * The reader is still signed in, their device still holds their words, and a
 * shell that drops every row the moment the network goes is wrong in the
 * direction that hurts.
 *
 * THE ANSWER. As long as the server has not answered, the display-only hint
 * (`signed-in-hint.ts`) stands in. Once it has answered, the hint is ignored
 * completely, so a signed-out visitor sees no rows of somebody else. Every caller
 * goes through this one hook so the sidebar, the drawer and the star cannot
 * disagree.
 *
 * IT DRAWS AND IT GATES NOTHING. Same rule as the hint: `authMiddleware` and
 * the server loaders decide who may do anything. The value here picks which
 * links to show.
 *
 * IT DOES NOT DECIDE SYNC. The sync session is installed from
 * `decideSyncSession` (`app/lib/sync/sync-decision.ts`), which also reads the
 * hint's pause. A PAUSED HINT STILL DRAWS THE SHELL here: the data on the device
 * is still there to read, and a paused sync is not a reason to take the rows away.
 *
 * SERVER AND FIRST CLIENT RENDER AGREE. Both hooks below start from "nothing
 * known" and switch to the real value after hydration.
 */
import { useMe } from '#app/hooks/use-me';
import { useSignedInHint } from '#app/hooks/use-signed-in-hint';

/** What {@link offlineHintUserId} reads. */
export interface OfflineHintInputs {
  /** Whether the browser reports a connection. */
  isOnline: boolean;
  /** The id in the signed-in hint, or `null` for no hint. */
  hintUserId: number | null;
}

/**
 * The hint's user id, but only while the browser is offline.
 *
 * @param inputs The connectivity flag and the stored hint.
 * @returns The hint's id while offline, `null` while online or with no hint.
 */
export function offlineHintUserId({ isOnline, hintUserId }: OfflineHintInputs): number | null {
  return isOnline ? null : hintUserId;
}

/** What {@link resolveEffectiveUserId} reads. */
export interface EffectiveUserIdInputs {
  /** The id the root data named, or `null` for nobody. */
  rootUserId: number | null;
  /** {@link offlineHintUserId} for this moment. */
  offlineHintUserId: number | null;
}

/**
 * The id the shell should draw for.
 *
 * @param inputs The root data's id and the offline hint.
 * @returns The root's id when it names somebody, otherwise the offline hint.
 */
export function resolveEffectiveUserId({ rootUserId, offlineHintUserId: hintUserId }: EffectiveUserIdInputs): number | null {
  return rootUserId ?? hintUserId;
}

/**
 * The signed-in user id for DRAWING, with or without an answer from the server.
 *
 * @returns The id the server named. Until it has answered, the hint's id. Otherwise `null`.
 */
export function useEffectiveUserId(): number | null {
  const me = useMe();
  const hint = useSignedInHint();
  const hasAnswered = me.status === 'known';
  return resolveEffectiveUserId({
    rootUserId: hasAnswered ? (me.user?.id ?? null) : null,
    // "Online" means here that the server has answered. `navigator.onLine` can say yes on a dead network.
    offlineHintUserId: offlineHintUserId({ isOnline: hasAnswered, hintUserId: hint?.userId ?? null }),
  });
}
