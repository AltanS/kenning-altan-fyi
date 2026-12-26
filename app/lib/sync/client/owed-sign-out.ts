/**
 * The sign-out that belongs to Erase. The cookie is out of reach for a script, so only the server can take
 * it back. While it is there, the next page is signed in and brings the copy of the account back.
 *
 * Without a network the sign-out is OWED. The new, empty store then holds the pause of the Erase, and as long
 * as it is there nothing comes back. Each page tries again when it starts and when the network returns.
 */
import { clearSignedInHint } from '#app/lib/auth/signed-in-hint';
import { reportError } from '#app/lib/report-error';
import { STORAGE_KEYS } from '#app/lib/shell/contract';
import { appDevice, pauseNewStore } from '#app/lib/store/app-device';
import type { Kv } from '#app/lib/store/ports';
import { clearSyncSession } from '#app/lib/sync/sync-session';
import { withSyncLock } from './lock';
import { isSyncFailed, SyncFailed } from './sync-failed';

type Fetch = typeof globalThis.fetch;

const SIGN_OUT_PATH = '/sign-out';
/** The reader waits for this with an empty device in front of them. */
const TIMEOUT_MS = 5000;

/** Call it when the databases are gone. It fails neither without a network nor without a store: the data is erased. */
export async function signOutAfterErase({ erasedAt, fetch }: { erasedAt: number; fetch?: Fetch }): Promise<void> {
  try {
    await signOutOnServer(fetch);
  } catch (cause) {
    if (!isSyncFailed(cause)) throw cause;
    await oweSignOut(erasedAt);
  }
}

async function oweSignOut(erasedAt: number): Promise<void> {
  try {
    await pauseNewStore({ reason: 'signed-out', at: erasedAt });
  } catch (cause) {
    reportError(cause, { operation: 'erase-device', step: 'pause' });
  }
}

/** The pause carries the time of the last Erase. The one that a plain sign-out leaves does not, and owes nothing. */
export async function owesSignOut(kv: Kv): Promise<boolean> {
  const erasedAt = localStorage.getItem(STORAGE_KEYS.erasedAt);
  // Before the store is opened, because most readers never erased anything.
  if (erasedAt === null) return false;
  const pause = await kv.get('syncPause');
  return pause?.reason === 'signed-out' && pause.at === Number(erasedAt);
}

/** True when a sign-out was owed and is done now. Throws `SyncFailed` when it is still owed. Call it under the sync lock. */
export async function payOwedSignOut({ kv, fetch }: { kv: Kv; fetch?: Fetch }): Promise<boolean> {
  if (!(await owesSignOut(kv))) return false;
  await signOutOnServer(fetch);
  await kv.set('syncPause', null);
  // Whoever the server has named on this page so far was named by the old cookie.
  clearSyncSession();
  clearSignedInHint();
  return true;
}

export interface OwedSignOutOptions {
  kv?: Kv;
  onSignedOut: () => void;
}

/** Tries now, and again when the network comes back. Returns the function that stops it. */
export function watchOwedSignOut({ kv = appDevice.store.kv, onSignedOut }: OwedSignOutOptions): () => void {
  async function settle(): Promise<void> {
    try {
      if (await withSyncLock(() => payOwedSignOut({ kv }))) onSignedOut();
    } catch (cause) {
      if (!isSyncFailed(cause)) reportError(cause, { operation: 'owed-sign-out' });
    }
  }
  const onOnline = (): void => void settle();
  window.addEventListener('online', onOnline);
  void settle();
  return () => window.removeEventListener('online', onOnline);
}

async function signOutOnServer(fetch: Fetch = globalThis.fetch): Promise<void> {
  let answer: Response;
  try {
    answer = await fetch(SIGN_OUT_PATH, {
      method: 'POST',
      credentials: 'same-origin',
      redirect: 'manual',
      // It arrives also when the reader closes the tab right after Erase.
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
