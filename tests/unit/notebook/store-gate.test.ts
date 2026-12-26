/** A browser that refuses to store anything gives no rows and no answer, so the notebook has to ask for it. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { refusesToStore } from '#app/components/notebook/store-gate';
import { createMemoryStore } from '#app/lib/store/memory';
import { StoreError } from '#app/lib/store/store-error';

const failing = (cause: Error) => ({ kv: { ...createMemoryStore().kv, get: () => Promise.reject(cause) } });

describe('a browser without storage', () => {
  it('is told apart from one that only has nothing yet', async () => {
    assert.equal(await refusesToStore(createMemoryStore()), false);
    assert.equal(await refusesToStore(failing(new DOMException('denied', 'SecurityError'))), true);
  });

  it('is not a store that another tab has closed: the page has its own notice for that', async () => {
    assert.equal(await refusesToStore(failing(new StoreError({ kind: 'closed', message: 'erased in another tab' }))), false);
  });
});
