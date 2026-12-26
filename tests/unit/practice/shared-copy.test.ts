import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { storedNote } from '#app/components/practice/plan/stored-note';
import { copy } from './helpers';

describe('the copy of Practice that the translate page shows', () => {
  it('fills in the minutes of the strip', () => {
    const [en, de] = [copy('practice'), copy('practice', 'de')];
    assert.deepEqual(
      [en('minutes', { count: 5 }), de('minutes', { count: 5 })],
      ['about 5 minutes', 'ungefähr 5 Minuten'],
    );
    assert.deepEqual(
      [en('minutes', { count: 1 }), de('minutes', { count: 1 })],
      ['about 1 minute', 'ungefähr 1 Minute'],
    );
  });

  it('has words for its buttons', () => {
    for (const lng of ['en', 'de'] as const) {
      const t = copy('practice', lng);
      const keys = ['start', 'notToday', 'notTodayToast', 'emptyAction'] as const;
      for (const key of keys) assert.notEqual(t(key), key);
    }
  });
});

const noteFor = (lng: 'en' | 'de', hint: Parameters<typeof storedNote>[0]): string =>
  copy('practice', lng)(storedNote(hint));

describe('what Practice says about where the answers are', () => {
  const account = { en: /account/u, de: /Konto/u };

  it('names the account only while the answers go there', () => {
    for (const lng of ['en', 'de'] as const) {
      const [signedOut, signedIn] = [noteFor(lng, null), noteFor(lng, { userId: 4 })];
      const paused = noteFor(lng, { userId: 4, pause: { reason: 'expired', at: 0 } });
      assert.doesNotMatch(signedOut, account[lng]);
      assert.match(signedIn, account[lng]);
      assert.equal(paused, signedOut);
    }
  });

  it('says nothing in the head of the session that is false with an account', () => {
    for (const lng of ['en', 'de'] as const)
      assert.doesNotMatch(copy('session', lng)('metaDescription'), /device|Gerät/u);
  });
});
