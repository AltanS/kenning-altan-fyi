import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { ENGINE_TABLE } from '#app/lib/ai/engine-table';
import { LANGS, pairKey } from '#app/lib/lang';

const PAIRS = LANGS.flatMap((from) => LANGS.filter((to) => to !== from).map((to) => pairKey(from, to)));
const TIERS = ['a', 'b', 'c', 'd'] as const;

describe('ENGINE_TABLE', () => {
  it('has a first engine for all 12 directed pairs on all four tiers, and never the direct one', () => {
    assert.equal(PAIRS.length, 12);
    for (const tier of TIERS) {
      for (const pair of PAIRS) {
        const first = ENGINE_TABLE[tier][pair]?.first ?? [];
        assert.ok(first.length > 0, `${tier} ${pair}`);
        assert.ok(!first.includes('direct'), `${tier} ${pair}`);
      }
    }
  });

  it('gives a second answer for German and Turkish on the laptop tiers only', () => {
    const withSecond = TIERS.flatMap((tier) =>
      PAIRS.filter((pair) => ENGINE_TABLE[tier][pair]?.second !== null).map((pair) => `${tier} ${pair}`),
    );
    assert.deepEqual(withSecond.toSorted(), ['c de-tr', 'c tr-de', 'd de-tr', 'd tr-de']);
  });
});
