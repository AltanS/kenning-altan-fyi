/**
 * When this page syncs: at the start, after a sign-in, when the network comes back, at a visit, and shortly
 * after a write. With nobody signed in it does nothing at all.
 *
 * A VISIT is the reader who comes back to the tab, or opens a screen that shows the account or its words. The
 * session may have ended in the meantime, because the password was changed or the account was deleted on
 * another device. A tab that nobody writes in would never hear of it.
 *
 * Every tab runs this. The Web Lock in `syncOnce` lets one of them sync at a time, and a row that one tab
 * has sent is no longer unsent in the others.
 */
import { reportError } from '#app/lib/report-error';
import { appDevice } from '#app/lib/store/app-device';
import type { SyncFailure } from '#app/lib/sync/wire';
import type { PushScope } from './client/cycle';
import { isSyncFailed } from './client/sync-failed';
import { syncOnce } from './client/sync-once';
import { getSyncSession, setSyncSessionListener } from './sync-session';

const SECOND = 1000;
/** After the last write. Someone who types a note writes many times. */
export const AFTER_WRITE_MS = 1.5 * SECOND;
/** After the first unsent write, also while the writing goes on. */
export const AFTER_WRITE_MAX_MS = 10 * SECOND;
export const BETWEEN_VISITS_MS = 60 * SECOND;
export const FIRST_RETRY_MS = 5 * SECOND;
export const LAST_RETRY_MS = 300 * SECOND;
/** A deploy is on its way, and the old server still answers. */
export const SERVER_TOO_OLD_MS = 60 * SECOND;

export interface SchedulerDeps {
  sync: (options: { scope: PushScope }) => Promise<boolean>;
  /** Calls back after each write, with the number of rows that wait to be sent. A refused row does not wait. */
  watchUnsent: (onCount: (count: number) => void) => () => void;
  askForUpdate: () => void;
  random: () => number;
}

const browser: SchedulerDeps = {
  sync: syncOnce,
  watchUnsent: (onCount) => appDevice.store.live.watch(countWaiting, onCount),
  askForUpdate: () => void askWorkerForUpdate(),
  random: Math.random,
};

async function countWaiting(): Promise<number> {
  const { device } = appDevice.store;
  const [unsent, refused] = await Promise.all([device.unsentCount(), device.refusedCount()]);
  return unsent - refused.tooLong - refused.unreadable;
}

/** What a visit does on this page. null while no scheduler runs. */
let visit: (() => void) | null = null;

/** The reader has opened a screen that shows the account or its words. */
export function countAsVisit(): void {
  visit?.();
}

/** Returns the function that stops it. */
export function startSyncScheduler(deps: SchedulerDeps = browser): () => void {
  if (globalThis.window === undefined) return () => undefined;
  const scheduler = createScheduler(deps);
  const onVisit = (): void => {
    if (document.visibilityState === 'visible') scheduler.onVisit();
  };
  visit = onVisit;
  window.addEventListener('online', scheduler.onOnline);
  // Two windows side by side are both visible all the time.
  window.addEventListener('focus', onVisit);
  document.addEventListener('visibilitychange', onVisit);
  setSyncSessionListener(scheduler.onSession);
  scheduler.onSession();
  return () => {
    window.removeEventListener('online', scheduler.onOnline);
    window.removeEventListener('focus', onVisit);
    document.removeEventListener('visibilitychange', onVisit);
    visit = null;
    setSyncSessionListener(null);
    scheduler.stop();
  };
}

type Timer = ReturnType<typeof setTimeout>;

function createScheduler({ sync, watchUnsent, askForUpdate, random }: SchedulerDeps) {
  /** Until the next start of the page: this build has to change before another request makes sense. */
  let isStopped = false;
  let isRunning = false;
  let runsAgain = false;
  let scope: PushScope = 'all';
  let retries = 0;
  let lastFailure: SyncFailure | null = null;
  let notBefore = 0;
  let lastStart = 0;
  let firstWriteAt: number | null = null;
  let waitTimer: Timer | undefined;
  let writeTimer: Timer | undefined;
  let stopWatching: (() => void) | null = null;

  async function run(): Promise<void> {
    if (isStopped || getSyncSession() === null) return;
    if (isRunning) {
      runsAgain = true;
      return;
    }
    const wait = notBefore - Date.now();
    if (wait > 0) {
      clearTimeout(waitTimer);
      waitTimer = setTimeout(() => void run(), wait);
      return;
    }
    clearTimeout(waitTimer);
    isRunning = true;
    runsAgain = false;
    firstWriteAt = null;
    lastStart = Date.now();
    try {
      await sync({ scope });
      retries = 0;
      lastFailure = null;
    } catch (cause) {
      onFailure(cause);
    } finally {
      isRunning = false;
    }
    if (runsAgain || notBefore > Date.now()) void run();
  }

  function onFailure(cause: unknown): void {
    // The session ended under this cycle. Whoever ended it has said why.
    if (getSyncSession() === null) return;
    if (!isSyncFailed(cause)) {
      isStopped = true;
      reportError(cause, { operation: 'sync' });
      return;
    }
    lastFailure = cause.failure;
    switch (cause.failure) {
      case 'retry-later':
      case 'epoch-changed': {
        const longest = Math.min(FIRST_RETRY_MS * 2 ** retries, LAST_RETRY_MS);
        retries += 1;
        // Spread out, or every device comes back in the same second after an outage.
        notBefore = Date.now() + longest * (0.5 + random() / 2);
        return;
      }
      case 'too-fast':
      case 'server-too-old':
        notBefore = Date.now() + (cause.waitMs ?? SERVER_TOO_OLD_MS);
        return;
      case 'account-full':
        // Full of deleted rows too, when it did not even take deletes.
        scope = scope === 'all' ? 'deletes' : 'none';
        return;
      case 'client-too-old':
        isStopped = true;
        askForUpdate();
        return;
      case 'expired':
      case 'other-account':
        return;
      case 'client-bug':
      case 'body-too-large':
        isStopped = true;
        reportError(cause, { operation: 'sync' });
    }
  }

  function onUnsent(count: number): void {
    if (count === 0 || scope === 'none' || isStopped) return;
    firstWriteAt ??= Date.now();
    const latest = firstWriteAt + AFTER_WRITE_MAX_MS - Date.now();
    clearTimeout(writeTimer);
    writeTimer = setTimeout(() => void run(), Math.max(0, Math.min(AFTER_WRITE_MS, latest)));
  }

  return {
    onSession: (): void => {
      // Only now, because it opens the store.
      if (getSyncSession() !== null) stopWatching ??= watchUnsent(onUnsent);
      void run();
    },
    onOnline: (): void => {
      if (lastFailure === 'retry-later') {
        retries = 0;
        notBefore = 0;
      }
      void run();
    },
    onVisit: (): void => {
      if (Date.now() - lastStart >= BETWEEN_VISITS_MS) void run();
    },
    stop: (): void => {
      isStopped = true;
      clearTimeout(waitTimer);
      clearTimeout(writeTimer);
      stopWatching?.();
    },
  };
}

/** The server speaks a newer version. The update ribbon shows as soon as the new worker is there. */
async function askWorkerForUpdate(): Promise<void> {
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    await registration?.update();
  } catch (cause) {
    reportError(cause, { operation: 'sync', step: 'update' });
  }
}
