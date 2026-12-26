import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { CACHE_SIZE, createSentenceCache } from '#app/lib/ai/translate/run-pieces';

const result = (text: string) => ({ text, pivot: null });

describe('sentence cache', () => {
  it('keeps 200 and drops the least recently used', () => {
    assert.equal(CACHE_SIZE, 200);
    const cache = createSentenceCache(2);
    cache.set('a', result('a'));
    cache.set('b', result('b'));
    cache.get('a');
    cache.set('c', result('c'));
    assert.equal(cache.get('b'), undefined);
    assert.ok(cache.get('a'));
    assert.ok(cache.get('c'));
  });
});
