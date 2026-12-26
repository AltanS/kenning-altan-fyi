import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { copy } from './helpers';

describe('the copy of Practice that the translate page shows', () => {
  it('fills in the numbers of the strip', () => {
    const en = copy('practice');
    const de = copy('practice', 'de');
    assert.deepEqual([en('readyCount', { count: 3 }), en('about', { minutes: 5 })], ['3 ready', 'about 5 minutes']);
    assert.deepEqual([de('readyCount', { count: 3 }), de('about', { minutes: 5 })], ['3 bereit', 'ungefähr 5 Minuten']);
  });

  it('has words for its buttons', () => {
    for (const lng of ['en', 'de'] as const) {
      const t = copy('practice', lng);
      const keys = ['start', 'notToday', 'notTodayToast', 'emptyAction'] as const;
      for (const key of keys) assert.notEqual(t(key), key);
    }
  });
});
