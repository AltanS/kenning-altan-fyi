/** The word list that "Explain this sentence" picks its phrase from. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { readConcepts } from '#app/components/model/lexicon';

describe('the word list', () => {
  it('is null while it is not on the device', async () => {
    const packs = { listed: async () => null, installed: async () => null };
    assert.equal(await readConcepts({ packs, read: async () => new ArrayBuffer(0) }), null);
  });
});
