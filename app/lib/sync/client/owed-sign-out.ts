/**
 * The sign-out on the server, and the one that is still owed.
 *
 * The cookie is out of reach for a script, so only the server can take it back. On this device the reader is
 * signed out at once, with or without a network. Until the server has answered, a mark in localStorage says
 * that the cookie still has to go. While it is there, this device treats the reader as signed out, whatever
 * the server says about the cookie, and nothing syncs. Each page tries again when it starts and when the
 * network returns.
 *
 * The mark lies beside the databases, so it also outlives an Erase, which deletes them all.
 */
import { markSignedOut } from '#app/lib/auth/signed-in-hint';
import { reportError } from '#app/lib/report-error';
import { STORAGE_KEYS } from '#app/lib/shell/contract';
import { clearSyncSession } from '#app/lib/sync/sync-session';
import { withSyncLock } from './lock';
import { isSyncFailed, SyncFailed } from './sync-failed';

type Fetch = typeof globalThis.fetch;

const SIGN_OUT_PATH = '/sign-out';
/** The reader waits for this. */
const TIMEOUT_MS = 5000;

export function owesSignOut(): boolean {
  try {
    return (globalThis.localStorage?.getItem(STORAGE_KEYS.signOutOwed) ?? null) !== null;
  } catch {
    return false;
  }
}

/** Never fails for want of a network. Call it when this device has already let go of the account. */
export async function signOutOrOwe(fetch?: Fetch): Promise<void> {
  // Before the request, because the reader can close the tab while it is on its way.
  mark();
  try {
    await signOutOnServer(fetch);
    unmark();
  } catch (cause) {
    if (!isSyncFailed(cause)) throw cause;
  }
}

/** True when a sign-out was owed and is done now. Throws `SyncFailed` when it is still owed. Call it under the sync lock. */
export async function payOwedSignOut(fetch?: Fetch): Promise<boolean> {
  if (!owesSignOut()) return false;
  await signOutOnServer(fetch);
  unmark();
  // A tab of the old build may have taken the old cookie for a sign-in in the meantime.
  clearSyncSession();
  markSignedOut();
  return true;
}

/** Tries now, and again when the network comes back. Returns the function that stops it. */
export function watchOwedSignOut({ onSignedOut }: { onSignedOut: () => void }): () => void {
  async function settle(): Promise<void> {
    if (!owesSignOut()) return;
    try {
      if (await withSyncLock(() => payOwedSignOut())) onSignedOut();
    } catch (cause) {
      if (!isSyncFailed(cause)) reportError(cause, { operation: 'owed-sign-out' });
    }
  }
  const onOnline = (): void => void settle();
  window.addEventListener('online', onOnline);
  void settle();
  return () => window.removeEventListener('online', onOnline);
}

function mark(): void {
  try {
    localStorage.setItem(STORAGE_KEYS.signOutOwed, String(Date.now()));
  } catch (cause) {
    reportError(cause, { operation: 'sign-out', step: 'mark' });
  }
}

function unmark(): void {
  try {
    localStorage.removeItem(STORAGE_KEYS.signOutOwed);
  } catch {
    // Blocked storage never held one.
  }
}

async function signOutOnServer(fetch: Fetch = globalThis.fetch): Promise<void> {
  let answer: Response;
  try {
    answer = await fetch(SIGN_OUT_PATH, {
      method: 'POST',
      credentials: 'same-origin',
      redirect: 'manual',
      // It arrives also when the reader closes the tab right after.
      keepalive: true,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (cause) {
    throw new SyncFailed({ failure: 'retry-later', message: 'No answer to the sign-out.', cause });
  }
  // The route answers with a redirect. Everything else is an error page, and the cookie is still there.
  if (answer.type === 'opaqueredirect') return;
  throw new SyncFailed({ failure: 'retry-later', message: `The sign-out answered ${answer.status}.` });
}
