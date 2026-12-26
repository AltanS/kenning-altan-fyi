/**
 * The account of this device was deleted on another one, and the reader has not closed the notice yet
 * (app/components/account-gone-notice.tsx).
 *
 * The mark is made when this device lets go of the words, which happens once. The answer of the server that
 * names the deleted account comes with every page, for as long as its cookie is there, so the mark cannot
 * follow that. It goes when the reader closes the notice, deletes the words, or signs in: the words are asked
 * about then.
 *
 * It lies in localStorage, beside the databases, so all tabs and the next page see it. It names nobody.
 */
import { reportError } from '#app/lib/report-error';
import { STORAGE_KEYS } from '#app/lib/shell/contract';

const listeners = new Set<() => void>();

export function isAccountGoneUntold(): boolean {
  try {
    return (globalThis.localStorage?.getItem(STORAGE_KEYS.accountGone) ?? null) !== null;
  } catch {
    return false;
  }
}

export function tellAccountGone(): void {
  try {
    localStorage.setItem(STORAGE_KEYS.accountGone, String(Date.now()));
  } catch (cause) {
    reportError(cause, { operation: 'account-gone' });
  }
  callListeners();
}

export function forgetAccountGone(): void {
  if (!isAccountGoneUntold()) return;
  localStorage.removeItem(STORAGE_KEYS.accountGone);
  callListeners();
}

/** Calls back when this tab or another one has changed it. Returns the function that stops it. */
export function subscribeAccountGone(onChange: () => void): () => void {
  const onStorage = (event: StorageEvent): void => {
    if (event.key === null || event.key === STORAGE_KEYS.accountGone) onChange();
  };
  listeners.add(onChange);
  globalThis.window?.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(onChange);
    globalThis.window?.removeEventListener('storage', onStorage);
  };
}

function callListeners(): void {
  for (const listener of listeners) listener();
}
