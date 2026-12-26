/**
 * signed-in-hint.ts, the one fact the app keeps so the shell can DRAW itself
 * offline, and the one fact that decides whether this device may sync:
 * "this browser holds the data of user N", and whether sync is paused.
 *
 * IT IS DISPLAY-ONLY, AND IT MAY ONLY WITHHOLD. It is never a credential, it
 * authorises nothing, and no decision that costs money or reveals data may read
 * it. The session cookie is httpOnly, so script cannot see whether it is still
 * valid, and offline there is no server to ask. Without a hint the root
 * `clientLoader` has to answer "nobody is signed in" when the network is gone,
 * and the sidebar, the bottom tabs and the favourite star all disappear from a
 * reader who is, in fact, still signed in and reading their own device. The
 * hint lets those controls stay where the reader left them. A wrong hint costs a
 * few navigation links that lead to a "this screen needs a connection" card, and
 * the server still refuses everything that needed an account the moment a
 * request reaches it.
 *
 * The only other thing the hint may do is HOLD SYNC BACK. A paused hint stops
 * this device from starting a sync request. It can never start one: a sync
 * session is still installed only from a root answer that named a user, and the
 * server still checks the cookie on every request.
 *
 * WHAT IT HOLDS: `{ userId, pause? }` and nothing else. `userId` is the account
 * whose data THIS DEVICE'S STORE holds, which is not always the account that is
 * signed in right now. `pause` says sync is withheld, why, and since when.
 * The address, the name and every flag stay on the server.
 *
 *   `expired`        the server ended the session (a 401). The data on the device
 *                    is still this account's. Signing in as the same account
 *                    resumes sync.
 *   `other-account`  somebody else signed in on a device that holds this
 *                    account's data. Nothing syncs until the data is erased or
 *                    the original account signs back in.
 *
 * Old values, `{ userId }` alone, still parse: a hint with no pause is a hint
 * with sync allowed.
 *
 * WHO WRITES IT
 *   - `confirmSignedInHint`, from the `_app.tsx` confirm effect, when a live
 *     root answer names a user: adopts the first account, clears a pause for the
 *     same account, or pauses for a different one.
 *   - `setSyncPause`, from `session-pause.ts` (a 401 or a 412 on a sync request).
 *   - `replaceSignedInHint`, from Erase when another account takes the device
 *     over, once the databases of the old one are gone.
 *   - `markSignedOut`, from `session-pause.ts`, when the reader signs out. See SIGNED OUT below.
 *   - `pauseForOwner`, from the sync client, when the store says that its rows
 *     belong to another account than the hint does. The store is right.
 * WHO CLEARS IT
 *   - `clearSignedInHint`, from Erase, when the data is gone, from the sign-out
 *     that an Erase without a network still owes, and after the account was
 *     deleted, when the data belongs to nobody. Nothing else.
 *
 * SIGNED OUT. The data stays on the device after a sign-out, so the device must
 * go on saying whose it is, or the next account would get it. But the shell must
 * draw a signed-out page. So the hint stays with `signedOut: true`,
 * {@link readSignedInHint} answers `null` for it, and {@link readDeviceAccount}
 * still names the account. The value also carries an `expired` pause. A tab of
 * the old build does not know `signedOut`, drops it, and reads a pause. With no
 * hint, that tab would send this data to whoever signs in next.
 *
 * SSR-SAFE AND NEVER THROWING. `localStorage` does not exist during a server
 * render, and in a browser it can throw on access (blocked storage, a private
 * window, a full quota). Every function here swallows that: a missing hint reads
 * as "no hint", and a failed write loses an optimisation, nothing more.
 *
 * EVERY WRITE TELLS THIS TAB. The browser's `storage` event fires in the OTHER
 * tabs only, so {@link subscribeSignedInHint} also keeps a module emitter that
 * each successful write and clear calls. A component that reads the hint through
 * `useSyncExternalStore` (`use-signed-in-hint.ts`) sees a pause the moment the
 * scheduler writes it.
 *
 * THE STORAGE IS INJECTABLE so the unit tests need no browser.
 */
import { z } from 'zod';

/** The `localStorage` key. Named for what it is, so nobody mistakes it for a session. */
export const SIGNED_IN_HINT_KEY = 'kenning-signed-in-hint';

/** The three `Storage` methods this module uses. */
export interface HintStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Why sync is withheld. See the header for what each one means. */
export type SyncPauseReason = 'expired' | 'other-account';

/** A pause: the reason, and when it began (epoch milliseconds). */
export interface SyncPause {
  reason: SyncPauseReason;
  at: number;
}

/** What the hint holds. */
export interface SignedInHint {
  /** The account whose data this device's store holds. */
  userId: number;
  /** Present while sync is withheld. */
  pause?: SyncPause;
}

/** Whose data this device holds, also after a sign-out. */
export interface DeviceAccount {
  userId: number;
  pause?: { reason: SyncPauseReason | 'signed-out'; at: number };
}

/** What `confirmSignedInHint` did. */
export type ConfirmOutcome = 'adopted' | 'confirmed' | 'other-account';

/**
 * What a stored value must look like to be believed. Anything else reads as no
 * hint, including a pause with a reason this build does not know: a hint that
 * cannot be understood must not be read as permission to sync.
 */
const hintSchema = z.object({
  userId: z.number().int().positive(),
  pause: z.object({ reason: z.enum(['expired', 'other-account']), at: z.number() }).optional(),
  signedOut: z.literal(true).optional(),
});

type StoredHint = z.infer<typeof hintSchema>;

/** Called after every successful write or clear in this tab. */
const listeners = new Set<() => void>();

/**
 * The browser's storage, or `null` where there is none or touching it throws.
 *
 * Reading `globalThis.localStorage` is itself the call that throws in a browser
 * that blocks storage, so the access sits inside the guard.
 */
function defaultStorage(): HintStorage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** Tells every subscriber in this tab that the stored hint may have changed. */
function notifyListeners(): void {
  for (const listener of listeners) listener();
}

/**
 * The stored text exactly as it sits in storage, or `null`.
 *
 * THIS IS THE SNAPSHOT `useSignedInHint` hands to `useSyncExternalStore`. A
 * string is a stable value, so React compares it with `Object.is` and does not
 * re-render when nothing changed; a freshly parsed object would be new on every
 * call and loop forever.
 *
 * @param storage Where to read. Left out, the browser's `localStorage`.
 * @returns The raw text, or `null` when there is none or storage is unavailable.
 */
export function readRawSignedInHint(storage: HintStorage | null = defaultStorage()): string | null {
  if (storage === null) return null;
  try {
    return storage.getItem(SIGNED_IN_HINT_KEY);
  } catch {
    return null;
  }
}

/**
 * Parse stored text into a hint.
 *
 * @param raw What {@link readRawSignedInHint} returned.
 * @returns The hint, or `null` when there is none or the text is not a valid hint.
 */
export function parseSignedInHint(raw: string | null): SignedInHint | null {
  const stored = parseStoredHint(raw);
  if (stored === null || stored.signedOut === true) return null;
  return stored.pause === undefined ? { userId: stored.userId } : { userId: stored.userId, pause: stored.pause };
}

function parseStoredHint(raw: string | null): StoredHint | null {
  if (raw === null) return null;
  try {
    const parsed = hintSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * Read the hint.
 *
 * @param storage Where to read. Left out, the browser's `localStorage`.
 * @returns The hint, or `null` when there is none, it does not parse, or storage is unavailable.
 */
export function readSignedInHint(storage: HintStorage | null = defaultStorage()): SignedInHint | null {
  return parseSignedInHint(readRawSignedInHint(storage));
}

/**
 * Whose data this device holds. Unlike {@link readSignedInHint} it also answers after a sign-out.
 *
 * @param storage Where to read. Left out, the browser's `localStorage`.
 */
export function readDeviceAccount(storage: HintStorage | null = defaultStorage()): DeviceAccount | null {
  return parseDeviceAccount(readRawSignedInHint(storage));
}

/** The same from stored text, for `useDeviceAccount`. */
export function parseDeviceAccount(raw: string | null): DeviceAccount | null {
  const stored = parseStoredHint(raw);
  if (stored === null) return null;
  const { userId, pause, signedOut } = stored;
  if (pause === undefined) return { userId };
  return { userId, pause: signedOut === true ? { reason: 'signed-out', at: pause.at } : pause };
}

/**
 * Store a hint and tell this tab. A write that changes nothing is skipped, and a
 * failed write is ignored.
 */
function writeHint({ hint, storage }: { hint: StoredHint; storage: HintStorage | null }): void {
  if (storage === null) return;
  try {
    const next = JSON.stringify(hint);
    if (storage.getItem(SIGNED_IN_HINT_KEY) === next) return;
    storage.setItem(SIGNED_IN_HINT_KEY, next);
  } catch {
    // A full or blocked store costs the offline shell its tabs, nothing else.
    return;
  }
  notifyListeners();
}

/**
 * Say which account a live server answer named, and what that means for the
 * data on this device.
 *
 * Only a LIVE root answer may call this. The offline fallback answer is built
 * from the hint itself, and confirming a hint with itself proves nothing.
 *
 * - No hint yet: this device adopts the account (`adopted`).
 * - The same account: any pause is removed (`confirmed`). This is how signing in
 *   again resumes sync.
 * - A different account: the hint keeps naming the account whose data is here
 *   and gains an `other-account` pause (`other-account`). An existing pause
 *   keeps its `at`, so the time shown is when the problem began.
 *
 * @param userId The id the live root data named.
 * @param storage Where to read and write. Left out, the browser's `localStorage`.
 */
export function confirmSignedInHint(userId: number, storage: HintStorage | null = defaultStorage()): ConfirmOutcome {
  const hint = readDeviceAccount(storage);
  if (hint === null) {
    writeHint({ hint: { userId }, storage });
    return 'adopted';
  }
  if (hint.userId === userId) {
    if (hint.pause !== undefined) writeHint({ hint: { userId }, storage });
    return 'confirmed';
  }
  writeHint({
    hint: { userId: hint.userId, pause: { reason: 'other-account', at: hint.pause?.at ?? Date.now() } },
    storage,
  });
  return 'other-account';
}

/**
 * Withhold sync, and say why.
 *
 * It OVERWRITES the reason. It changes nothing when there is no hint: a pause
 * needs an account whose data it protects, and inventing one here would let a
 * 401 on a signed-out page create a hint out of nothing. An existing pause keeps
 * its `at`.
 *
 * @param reason Why sync is withheld.
 * @param storage Where to read and write. Left out, the browser's `localStorage`.
 */
export function setSyncPause(reason: SyncPauseReason, storage: HintStorage | null = defaultStorage()): void {
  const hint = readSignedInHint(storage);
  if (hint === null) return;
  writeHint({ hint: { userId: hint.userId, pause: { reason, at: hint.pause?.at ?? Date.now() } }, storage });
}

/**
 * Say that the reader signed out and the data stays. It changes nothing on a device that holds no account's data.
 *
 * @param storage Where to read and write. Left out, the browser's `localStorage`.
 */
export function markSignedOut(storage: HintStorage | null = defaultStorage()): void {
  const account = readDeviceAccount(storage);
  if (account === null) return;
  writeHint({ hint: { userId: account.userId, pause: { reason: 'expired', at: Date.now() }, signedOut: true }, storage });
}

/**
 * Name the account that the store says its rows belong to, and withhold sync for the one that is signed in.
 *
 * @param ownerId The owner in the store.
 * @param storage Where to write. Left out, the browser's `localStorage`.
 */
export function pauseForOwner(ownerId: number, storage: HintStorage | null = defaultStorage()): void {
  writeHint({ hint: { userId: ownerId, pause: { reason: 'other-account', at: Date.now() } }, storage });
}

/**
 * Replace the hint with a fresh one for another account, with no pause.
 *
 * ONLY ERASE CALLS THIS, after the old account's databases are gone:
 * the device then holds nothing, and the account signed in now is the one whose
 * data it will pull.
 *
 * @param userId The account the device will hold data for from now on.
 * @param storage Where to write. Left out, the browser's `localStorage`.
 */
export function replaceSignedInHint(userId: number, storage: HintStorage | null = defaultStorage()): void {
  writeHint({ hint: { userId }, storage });
}

/**
 * Forget the hint. A failed delete is ignored.
 *
 * ONLY Erase and the end of an account call this. See the header.
 *
 * @param storage Where to delete. Left out, the browser's `localStorage`.
 */
export function clearSignedInHint(storage: HintStorage | null = defaultStorage()): void {
  if (storage === null) return;
  try {
    storage.removeItem(SIGNED_IN_HINT_KEY);
  } catch {
    // Nothing to do: the hint is display-only and the next write replaces it.
    return;
  }
  notifyListeners();
}

/**
 * Call back when the stored hint may have changed.
 *
 * Two sources feed it: this module's own writes and clears, which the browser's
 * `storage` event never reports to the tab that made them, and the `storage`
 * event itself, which reports a change made in another tab. A `null` key is the
 * event for `localStorage.clear()`.
 *
 * @param onChange Called with no arguments. Read the hint again inside it.
 * @returns A function that stops the callbacks.
 */
export function subscribeSignedInHint(onChange: () => void): () => void {
  listeners.add(onChange);
  if (globalThis.window === undefined) {
    return () => {
      listeners.delete(onChange);
    };
  }

  const onStorage = (event: StorageEvent): void => {
    if (event.key === null || event.key === SIGNED_IN_HINT_KEY) onChange();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener('storage', onStorage);
  };
}
