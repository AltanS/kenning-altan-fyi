/** Which screens ask again whether the session of this device is still alive, when the reader opens them. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { showsAccount } from '#app/lib/sync/account-screens';

describe('a screen that says who is signed in, or shows the words of the account', () => {
  for (const path of ['/settings', '/settings/', '/account', '/history', '/saved', '/notes', '/notes/n-1']) {
    it(`is ${path}`, () => assert.equal(showsAccount(path), true));
  }

  for (const path of ['/', '/practice', '/practice/session', '/check', '/attribution']) {
    it(`is not ${path}`, () => assert.equal(showsAccount(path), false));
  }
});
