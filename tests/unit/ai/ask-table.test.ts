/**
 * The way of asking is data, and a test result counts only for the way that was tested. So a changed row is a
 * change of what was measured: this pin turns red, and whoever changes a row looks at the results too.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { describe, it } from 'node:test';

import { ASK_TABLE, MODEL_CLASSES, MODEL_ROWS, rowOf, TUTOR_MOVES } from '#app/lib/ai/tutor/ask-table';

const hashOf = (value: typeof ASK_TABLE | typeof MODEL_ROWS): string => createHash('sha256').update(JSON.stringify(value)).digest('hex');

describe('the table of the ways of asking', () => {
  it('is the table that was measured', () => {
    assert.equal(hashOf(ASK_TABLE), 'a995ac03deba3370dc32186f3eeb433832d827bba5c4c3f1a2c4239228c82dfd');
    assert.equal(hashOf(MODEL_ROWS), 'd5e3d0edab826c1eda6565f574625018d75f44f786a8d87a4504dbd19236a784');
  });

  it('offers every move to every class, with room for an answer', () => {
    for (const move of TUTOR_MOVES) {
      for (const cls of MODEL_CLASSES) {
        const style = ASK_TABLE[move][cls];
        assert.equal(style.offered, true, move + ' ' + cls);
        assert.ok(style.maxTokens > 0 && style.guards.length > 0, move + ' ' + cls);
      }
    }
  });

  it('knows the families by the ids that the providers write', () => {
    const cases = [
      ['anthropic/claude-sonnet-5.6', 'cloud', 'capable'],
      ['google/gemini-3.8-flash', 'cloud', 'middle'],
      ['qwen/qwen3.5-9b', 'cloud', 'small'],
      ['gemma4:e4b', 'this-computer', 'small'],
      ['gemma-4-E4B-it-web@3904d826', 'device', 'small'],
      ['some-new-model', 'cloud', 'middle'],
      ['some-new-model', 'this-computer', 'small'],
    ] as const;
    for (const [model, place, cls] of cases) assert.equal(rowOf(model, place).cls, cls, model);
  });
});
