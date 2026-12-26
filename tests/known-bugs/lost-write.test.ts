/**
 * KNOWN BUG 1: a write that lands during a sync cycle is lost.
 *
 * The cycle reads the device once, talks to the server, then REPLACES every synced table with what it
 * read plus what came back. A list the reader made in between is gone, and nothing says so.
 *
 * BOTH CASES FAIL ON PURPOSE. This folder is outside the `tests/unit` glob, so the gate stays green.
 * Run them with:
 *   node --import tsx --experimental-test-module-mocks --test "tests/known-bugs/*.test.ts"
 * When sync runs on the new store, this file moves to `tests/unit/store/` and drives the new cycle with
 * the same two cases.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createPrimaryStore } from '#app/lib/local-store/store';
import { listLocalLists, putLocalList, writeMergedSnapshot } from '#app/lib/local-store/primary-store';
import { parseRemoteSnapshot, readLocalSnapshot } from '#app/lib/sync/local-store-bridge';
import { runSyncCycleUnlocked } from '#app/lib/sync/orchestrator';
import { emptySyncState } from '#app/lib/sync/sync-state';

type PrimaryStore = ReturnType<typeof createPrimaryStore>;

interface CycleOptions {
  store: PrimaryStore;
  /** Runs while the push is on the wire, which is where a reader's tap can land. */
  duringPush: () => Promise<void>;
}

/** One cycle for a fresh account: nothing on the server yet, and every push is accepted. */
async function runCycle({ store, duringPush }: CycleOptions): Promise<void> {
  let state = emptySyncState();
  await runSyncCycleUnlocked({
    userId: 1,
    http: {
      pullBlob: () => Promise.resolve(null),
      pushBlob: async () => {
        await duringPush();
        return { status: 'accepted', newVersion: 1 };
      },
    },
    state: {
      load: () => state,
      save: (next) => {
        state = next;
      },
      clear: () => {},
    },
    readSnapshot: () => readLocalSnapshot({ store }),
    applySnapshot: ({ merged }) => writeMergedSnapshot(merged, { store }),
    parseRemoteSnapshot,
  });
}

interface SaveOptions {
  store: PrimaryStore;
  id: string;
  name: string;
}

async function saveList({ store, id, name }: SaveOptions): Promise<void> {
  await putLocalList({ id, name, languagePair: '' }, { store });
}

async function listNames(store: PrimaryStore): Promise<string[]> {
  const lists = await listLocalLists({ store });
  return lists.map((list) => list.name);
}

describe('a write during a sync cycle', () => {
  it('keeps a list that was created while the push was on the wire', async () => {
    const store = createPrimaryStore();
    await saveList({ store, id: 'a', name: 'Before' });

    await runCycle({ store, duringPush: () => saveList({ store, id: 'b', name: 'During' }) });

    assert.deepEqual(await listNames(store), ['Before', 'During']);
  });

  it('keeps a rename that was made while the push was on the wire', async () => {
    const store = createPrimaryStore();
    await saveList({ store, id: 'a', name: 'Old name' });

    await runCycle({ store, duringPush: () => saveList({ store, id: 'a', name: 'New name' }) });

    assert.deepEqual(await listNames(store), ['New name']);
  });
});
