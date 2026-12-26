import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { withClock24 } from '#app/lib/ai/translate/clock';

describe('the time in the English middle step', () => {
  it('gets 24 hours', () => {
    assert.equal(withClock24('The train departs at 2:35 p.m.'), 'The train departs at 14:35.');
    assert.equal(withClock24('We close at 8 pm on Friday.'), 'We close at 20:00 on Friday.');
    assert.equal(withClock24('Open from 9 a.m. to 6 p.m. every day.'), 'Open from 09:00 to 18:00 every day.');
    assert.equal(withClock24('At 7:05 PM, please.'), 'At 19:05, please.');
  });

  it('knows noon and midnight', () => {
    assert.equal(withClock24('Lunch is at 12 p.m.'), 'Lunch is at 12:00.');
    assert.equal(withClock24('The bar closes at 12:30 a.m.'), 'The bar closes at 00:30.');
  });

  it('leaves everything else alone', () => {
    for (const text of [
      'I am 12 and she is 14.',
      'The train departs at 14:35.',
      'Room 12 amounts to 5 pmol.',
      '10 ampere',
    ])
      assert.equal(withClock24(text), text);
  });
});
