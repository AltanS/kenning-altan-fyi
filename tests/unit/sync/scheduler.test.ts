/** When a page syncs, and what each failure does to the next try (the table in app/lib/sync/wire.ts). */
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';

import type { PushScope } from '#app/lib/sync/client/cycle';
import type { SyncFailure } from '#app/lib/sync/wire';
import { FakePage } from './browser';

const reported: unknown[] = [];
mock.module('#app/lib/report-error', { namedExports: { reportError: (cause: unknown) => void reported.push(cause) } });

const { AFTER_WRITE_MAX_MS, AFTER_WRITE_MS, BETWEEN_VISITS_MS, countAsVisit, FIRST_RETRY_MS, LAST_RETRY_MS, SERVER_TOO_OLD_MS, startSyncScheduler } =
  await import('#app/lib/sync/scheduler');
const { SyncFailed } = await import('#app/lib/sync/client/sync-failed');
const { clearSyncSession, setSyncSession } = await import('#app/lib/sync/sync-session');

const page = new FakePage();
/** What each sync was asked, in order. */
let syncs: { scope: PushScope }[] = [];
let fails: () => Error | null = () => null;
let updates = 0;
let onUnsent: (count: number) => void = () => undefined;
let isWatching = false;
let stop: () => void = () => undefined;

beforeEach(() => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  page.install();
  reported.length = 0;
  syncs = [];
  fails = () => null;
  updates = 0;
  isWatching = false;
});

afterEach(() => {
  stop();
  clearSyncSession();
  page.remove();
  mock.timers.reset();
});

async function start({ signedIn = true } = {}): Promise<void> {
  if (signedIn) setSyncSession({ userId: 4 });
  stop = startSyncScheduler({
    sync: async (options) => {
      syncs.push(options);
      const failure = fails();
      if (failure !== null) throw failure;
      return true;
    },
    watchUnsent: (onCount) => {
      onUnsent = onCount;
      isWatching = true;
      return () => {
        isWatching = false;
      };
    },
    askForUpdate: () => {
      updates += 1;
    },
    // The longest wait of the spread.
    random: () => 1,
  });
  await settle();
}

/** Every promise that is ready runs. */
async function settle(): Promise<void> {
  for (let round = 0; round < 5; round += 1) await new Promise<void>((resolve) => setImmediate(resolve));
}

async function pass(ms: number): Promise<void> {
  mock.timers.tick(ms);
  await settle();
}

function failWith(failure: SyncFailure, waitMs: number | null = null): void {
  fails = () => new SyncFailed({ failure, message: failure, waitMs });
}

describe('a page syncs', () => {
  it('at the start, and when somebody signs in', async () => {
    await start({ signedIn: false });
    assert.equal(syncs.length, 0);
    assert.equal(isWatching, false, 'and the store stays closed');
    setSyncSession({ userId: 4 });
    await settle();
    assert.equal(syncs.length, 1);
    assert.equal(isWatching, true);
  });

  it('a moment after the last write', async () => {
    await start();
    onUnsent(1);
    await pass(AFTER_WRITE_MS - 1);
    onUnsent(2);
    await pass(AFTER_WRITE_MS - 1);
    assert.equal(syncs.length, 1);
    await pass(1);
    assert.equal(syncs.length, 2);
  });

  it('also while the reader goes on writing', async () => {
    await start();
    for (let ms = 0; ms < AFTER_WRITE_MAX_MS; ms += 1000) {
      onUnsent(1);
      await pass(1000);
    }
    assert.equal(syncs.length, 2);
  });

  it('not when a change left nothing unsent, which is a page of the server', async () => {
    await start();
    onUnsent(0);
    await pass(AFTER_WRITE_MAX_MS);
    assert.equal(syncs.length, 1);
  });

  it('when the reader comes back to the tab, but not at every glance', async () => {
    await start();
    page.show();
    await settle();
    assert.equal(syncs.length, 1);
    await pass(BETWEEN_VISITS_MS);
    page.show('hidden');
    await settle();
    assert.equal(syncs.length, 1);
    page.show();
    await settle();
    assert.equal(syncs.length, 2);
  });

  const visits = {
    'comes back to the tab': () => page.show(),
    'comes back from another window': () => page.focus(),
    'opens a screen that shows the account or its words': () => countAsVisit(),
  } satisfies Record<string, () => void>;
  for (const [name, visit] of Object.entries(visits)) {
    it(`when the reader ${name}, at most once a minute`, async () => {
      assert.equal(BETWEEN_VISITS_MS, 60_000);
      await start();
      await pass(BETWEEN_VISITS_MS - 1);
      visit();
      await settle();
      assert.equal(syncs.length, 1, 'too early');
      await pass(1);
      for (let time = 0; time < 5; time += 1) visit();
      await settle();
      assert.equal(syncs.length, 2);
    });

    it(`not when the reader ${name} and nobody is signed in`, async () => {
      await start({ signedIn: false });
      await pass(BETWEEN_VISITS_MS);
      visit();
      await settle();
      assert.equal(syncs.length, 0);
    });
  }

  it('not for a visit while the tab is hidden', async () => {
    await start();
    page.show('hidden');
    await pass(BETWEEN_VISITS_MS);
    page.focus();
    countAsVisit();
    await settle();
    assert.equal(syncs.length, 1);
  });

  it('one at a time, and once more when something came up meanwhile', async () => {
    const open: ((value: boolean) => void)[] = [];
    let runs = 0;
    setSyncSession({ userId: 4 });
    stop = startSyncScheduler({
      sync: () => {
        runs += 1;
        return new Promise((resolve) => {
          open.push(resolve);
        });
      },
      watchUnsent: () => () => undefined,
      askForUpdate: () => undefined,
      random: () => 1,
    });
    page.goOnline();
    page.goOnline();
    await settle();
    assert.equal(runs, 1);
    open[0]?.(true);
    await settle();
    assert.equal(runs, 2);
    open[1]?.(true);
    await settle();
    assert.equal(runs, 2);
  });

  it('no more after it was stopped', async () => {
    await start();
    onUnsent(1);
    stop();
    page.goOnline();
    await pass(BETWEEN_VISITS_MS);
    page.focus();
    countAsVisit();
    await settle();
    assert.equal(syncs.length, 1);
    assert.equal(isWatching, false);
  });
});

describe('after a failure', () => {
  it("'retry-later' waits twice as long each time, up to a limit, and reports nothing", async () => {
    failWith('retry-later');
    await start();
    let expected = 1;
    for (let wait = FIRST_RETRY_MS; wait < 4 * LAST_RETRY_MS; wait *= 2) {
      const longest = Math.min(wait, LAST_RETRY_MS);
      await pass(longest - 1);
      assert.equal(syncs.length, expected, `too early, after ${longest} ms`);
      await pass(1);
      expected += 1;
      assert.equal(syncs.length, expected);
    }
    assert.deepEqual(reported, []);
  });

  it("'retry-later' tries at once when the network comes back, and a success starts over", async () => {
    failWith('retry-later');
    await start();
    await pass(FIRST_RETRY_MS);
    fails = () => null;
    page.goOnline();
    await settle();
    assert.equal(syncs.length, 3);
    await pass(LAST_RETRY_MS);
    assert.equal(syncs.length, 3, 'the wait of the failure is over too');
    failWith('retry-later');
    page.show();
    await settle();
    await pass(FIRST_RETRY_MS);
    assert.equal(syncs.length, 5);
  });

  it('a write does not cut the wait short', async () => {
    failWith('retry-later');
    await start();
    onUnsent(1);
    await pass(AFTER_WRITE_MS);
    assert.equal(syncs.length, 1);
    await pass(FIRST_RETRY_MS - AFTER_WRITE_MS);
    assert.equal(syncs.length, 2);
  });

  it("'too-fast' waits as long as the server says, also when the network comes back", async () => {
    failWith('too-fast', 90_000);
    await start();
    page.goOnline();
    await pass(89_999);
    assert.equal(syncs.length, 1);
    await pass(1);
    assert.equal(syncs.length, 2);
  });

  it("'server-too-old' tries again after a minute", async () => {
    failWith('server-too-old');
    await start();
    await pass(SERVER_TOO_OLD_MS - 1);
    assert.equal(syncs.length, 1);
    await pass(1);
    assert.equal(syncs.length, 2);
  });

  it("'account-full' goes on with deletes only, and a delete starts a sync", async () => {
    failWith('account-full');
    await start();
    fails = () => null;
    for (let write = 0; write < 2; write += 1) {
      onUnsent(1);
      await pass(AFTER_WRITE_MS);
    }
    assert.deepEqual(syncs, [{ scope: 'all' }, { scope: 'deletes' }, { scope: 'deletes' }]);
  });

  it("'account-full' for deletes too goes on without sending, and a write starts nothing", async () => {
    failWith('account-full');
    await start();
    onUnsent(1);
    await pass(AFTER_WRITE_MS);
    fails = () => null;
    onUnsent(1);
    await pass(AFTER_WRITE_MAX_MS);
    assert.equal(syncs.length, 2);
    await pass(BETWEEN_VISITS_MS);
    page.show();
    await settle();
    assert.deepEqual(syncs, [{ scope: 'all' }, { scope: 'deletes' }, { scope: 'none' }]);
  });

  it("'client-too-old' asks for the new build and stops", async () => {
    failWith('client-too-old');
    await start();
    await tryEverything();
    assert.equal(syncs.length, 1);
    assert.equal(updates, 1);
    assert.deepEqual(reported, []);
  });

  for (const failure of ['client-bug', 'body-too-large'] as const) {
    it(`'${failure}' is reported once and stops`, async () => {
      failWith(failure);
      await start();
      await tryEverything();
      assert.equal(syncs.length, 1);
      assert.equal(reported.length, 1);
    });
  }

  it('an error that no table knows is reported once and stops', async () => {
    fails = () => new Error('a bug in this app');
    await start();
    await tryEverything();
    assert.equal(syncs.length, 1);
    assert.equal(reported.length, 1);
  });

  it('nothing is reported when the session ended under the sync', async () => {
    fails = () => {
      clearSyncSession();
      return new SyncFailed({ failure: 'retry-later', message: 'aborted' });
    };
    await start();
    await tryEverything();
    assert.equal(syncs.length, 1);
    assert.deepEqual(reported, []);
  });
});

async function tryEverything(): Promise<void> {
  onUnsent(1);
  page.goOnline();
  await pass(LAST_RETRY_MS * 2);
  page.show();
  await settle();
}
