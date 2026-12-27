/** A row of `abuse_counters` does not say whom it counts. */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { counterKey } from '#app/lib/abuse/counter-key.server';

const ADDRESS = 'reader@example.com';
const before = { pepper: process.env.ABUSE_HASH_PEPPER, secret: process.env.SESSION_SECRET };

function setSecrets({ pepper, secret }: { pepper: string | undefined; secret: string | undefined }): void {
  delete process.env.ABUSE_HASH_PEPPER;
  delete process.env.SESSION_SECRET;
  if (pepper !== undefined) process.env.ABUSE_HASH_PEPPER = pepper;
  if (secret !== undefined) process.env.SESSION_SECRET = secret;
}

beforeEach(() => setSecrets({ pepper: 'a pepper', secret: 'a secret' }));
afterEach(() => setSecrets(before));

describe('the key of a counter', () => {
  it('is its scope and a hash, and holds nothing of the address', () => {
    const key = counterKey('signup-address-day', ADDRESS);
    assert.match(key, /^signup-address-day:[0-9a-f]{32}$/);
    assert.doesNotMatch(key, /reader|example/);
  });

  it('is the same for the same address, and another one for another address', () => {
    assert.equal(counterKey('signup-address-day', ADDRESS), counterKey('signup-address-day', ADDRESS));
    assert.notEqual(counterKey('signup-address-day', ADDRESS), counterKey('signup-address-day', `x${ADDRESS}`));
  });

  it('does not show that two counters are about one address', () => {
    const [, sentToday] = counterKey('signup-address-day', ADDRESS).split(':');
    const [, resetToday] = counterKey('reset-address-day', ADDRESS).split(':');
    assert.notEqual(sentToday, resetToday);
  });

  it('cannot be made without the secret of the server', () => {
    const key = counterKey('signup-address-day', ADDRESS);
    setSecrets({ pepper: 'another pepper', secret: 'a secret' });
    assert.notEqual(counterKey('signup-address-day', ADDRESS), key);
  });

  it('is made with the session secret when there is no pepper of its own', () => {
    setSecrets({ pepper: undefined, secret: 'a pepper' });
    const key = counterKey('signup-address-day', ADDRESS);
    setSecrets({ pepper: 'a pepper', secret: undefined });
    assert.equal(counterKey('signup-address-day', ADDRESS), key);
  });

  it('keeps the counts that are in the database today', () => {
    // Made with the code before. An address that had its mails would get new ones if this changed.
    assert.equal(counterKey('signup-address-total', ADDRESS), 'signup-address-total:37c79e3182e6bc2d87e0e4c20a64b49e');
  });
});
