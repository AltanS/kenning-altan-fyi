/** A rule table on a phone: it never needs a sideways scroll, and a table that fits stays in one piece. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { tableParts } from '#app/components/practice/course/table-parts';
import type { RuleTable } from '#app/lib/tutor/types';

function table(...rows: string[][]): RuleTable {
  return { head: (rows[0] ?? []).map((_, at) => ({ en: `c${at}`, de: `c${at}` })), rows };
}

describe('the parts of a rule table on a phone', () => {
  it('is one part when it fits, also when a cell has to wrap between its words', () => {
    assert.deepEqual(tableParts(table(['ben', 'yorgun|um|', 'öğrenci|yim|', 'değil|im|'])), [[0, 1, 2, 3]]);
    assert.deepEqual(tableParts(table(['kochen', 'ich habe |ge|koch|t|', 'gehen', 'ich bin |ge|gang|en|'])), [
      [0, 1, 2, 3],
    ]);
  });

  it('starts every part with the first column, and shows every other column once', () => {
    const past = table(['nosotros', 'habl|asteis|', 'com|isteis|', 'fu|isteis|', 'h|icisteis|', 't|uvisteis|']);
    assert.deepEqual(tableParts(past), [
      [0, 1, 2, 3],
      [0, 4, 5],
    ]);
  });

  it('counts the longest word of any row, and not the marks for the ink', () => {
    const present = table(
      ['ben', 'gel|iyorum|', 'bekl|iyorum|', 'gel|miyorum|'],
      ['siz', 'gel|iyorsunuz|', 'bekl|iyorsunuz|', 'gel|miyorsunuz|'],
    );
    assert.deepEqual(tableParts(present), [
      [0, 1, 2],
      [0, 3],
    ]);
  });
});
