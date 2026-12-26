/**
 * use-effective-user-id.ts, "is somebody signed in?" for everything that only
 * needs to DRAW or to SAY it, answered the same way everywhere.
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
 * goes through this one hook so the account menu, Settings and the notices cannot
 * disagree.
 *
 * THE LAST ANSWER COUNTS, WHEREVER IT CAME FROM. A sync that is refused is an
 * answer too, and so is the one of an earlier page. Both stand in the hint as the
 * pause `expired`, and then nobody is signed in, with or without a network. Being
 * offline by itself changes nothing.
 *
 * IT DRAWS AND IT GATES NOTHING. Same rule as the hint: `authMiddleware` and
 * the server loaders decide who may do anything. The value here picks which
 * links to show.
 *
 * IT DOES NOT DECIDE SYNC. The sync session is installed from
 * `decideSyncSession` (`app/lib/sync/sync-decision.ts`), which also reads the
 * hint's pause. The words on the device stay readable in every case.
 *
 * SERVER AND FIRST CLIENT RENDER AGREE. Both hooks below start from "nothing
 * known" and switch to the real value after hydration.
 */
import { useMe } from '#app/hooks/use-me';
import { useDeviceAccount, useSignedInHint } from '#app/hooks/use-signed-in-hint';
import type { SignedInHint } from '#app/lib/auth/signed-in-hint';
import type { MeState } from '#app/lib/shell/me-store';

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
 * Who is signed in, from what this device has heard so far.
 *
 * @returns `null` once the session has ended. The id the server named. Until it has answered, the hint's id.
 */
export function signedInUserId({ me, hint }: { me: MeState; hint: SignedInHint | null }): number | null {
  const hasAnswered = me.status === 'known';
  if (hint?.pause?.reason === 'expired') return null;
  return resolveEffectiveUserId({
    rootUserId: hasAnswered ? (me.user?.id ?? null) : null,
    // "Online" means here that the server has answered. `navigator.onLine` can say yes on a dead network.
    offlineHintUserId: offlineHintUserId({ isOnline: hasAnswered, hintUserId: hint?.userId ?? null }),
  });
}

/** The signed-in user id for DRAWING, with or without an answer from the server. */
export function useEffectiveUserId(): number | null {
  return signedInUserId({ me: useMe(), hint: useSignedInHint() });
}

/**
 * 'signed-out': nobody is signed in, and the words on this device belong to an account. 'guest': nobody is, and
 * they belong to nobody.
 */
export type ReaderState = 'signed-in' | 'signed-out' | 'guest';

export function readerStateOf({ userId, deviceUserId }: { userId: number | null; deviceUserId: number | null }): ReaderState {
  if (userId !== null) return 'signed-in';
  return deviceUserId === null ? 'guest' : 'signed-out';
}

/** For the sentences that say what happens to the words. */
export function useReaderState(): ReaderState {
  return readerStateOf({ userId: useEffectiveUserId(), deviceUserId: useDeviceAccount()?.userId ?? null });
}
