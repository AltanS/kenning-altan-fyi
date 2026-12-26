/** The line "Tap a word" goes after the first tap. It is a hint, so a store that fails must not get in the way. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { hasTappedWord, keepWordTapped } from '#app/lib/page/tapped-word';
import type { Store } from '#app/lib/store/ports';
import { MONDAY, pageStore } from './fixtures';

const fail = async (): Promise<never> => {
  throw new Error('the store is closed');
};

describe('the first tap on a word', () => {
  it('is kept on this device', async () => {
    const store = pageStore({ now: MONDAY });
    assert.equal(await hasTappedWord(store), false);
    await keepWordTapped(store);
    assert.equal(await hasTappedWord(store), true);
  });

  it('is written once', async () => {
    const { kv } = pageStore({ now: MONDAY });
    let writes = 0;
    const counted: Store['kv'] = {
      ...kv,
      set: async (key, value) => {
        writes += 1;
        await kv.set(key, value);
      },
    };
    await keepWordTapped({ kv: counted });
    await keepWordTapped({ kv: counted });
    assert.equal(writes, 1);
  });

  it('never fails for the reader, and without an answer the hint stays away', async () => {
    const { kv } = pageStore({ now: MONDAY });
    assert.equal(await hasTappedWord({ kv: { ...kv, get: fail } }), true);
    await keepWordTapped({ kv: { ...kv, get: fail } });
    await keepWordTapped({ kv: { ...kv, set: fail } });
  });
});
