/**
 * The switch for new accounts. A setting that is missing or misspelled must not
 * open the door, which is how a flood of robots came in once.
 */
import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { CONFIG } from '#app/config';

const before = process.env.SIGN_UP;

afterEach(() => {
  delete process.env.SIGN_UP;
  if (before !== undefined) process.env.SIGN_UP = before;
});

describe('SIGN_UP', () => {
  it('means invite when nobody has set it', () => {
    delete process.env.SIGN_UP;
    assert.equal(CONFIG.signUp.mode, 'invite');
  });

  for (const value of ['', 'invite', 'OPEN', 'open ', 'opne', 'true', '1', 'closed']) {
    it(`means invite when it is "${value}"`, () => {
      process.env.SIGN_UP = value;
      assert.equal(CONFIG.signUp.mode, 'invite');
    });
  }

  it('opens the door for the exact word', () => {
    process.env.SIGN_UP = 'open';
    assert.equal(CONFIG.signUp.mode, 'open');
  });
});
