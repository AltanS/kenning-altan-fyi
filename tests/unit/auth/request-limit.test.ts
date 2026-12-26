/**
 * What counts as one caller, and what the one beside them still can do.
 */
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { networkOf } from '#app/middleware/client-network';
import { CLIENT_IP_HEADER, clientNetwork, resetRateLimits, spendRequest, tooManyTries } from '#app/middleware/rate-limit';

beforeEach(resetRateLimits);

/** One try out of two a minute. */
function spendOfTwo(key: string): number | null {
  return spendRequest({ key, limit: 2, windowMs: 60_000 });
}

describe('networkOf', () => {
  it('keeps an IPv4 address, also when it comes in the IPv6 form', () => {
    assert.equal(networkOf('203.0.113.9'), '203.0.113.9');
    assert.equal(networkOf('::ffff:203.0.113.9'), '203.0.113.9');
    assert.equal(networkOf('::FFFF:203.0.113.9'), '203.0.113.9');
  });

  it('takes an IPv6 address as the first 64 bits of it, however it is written', () => {
    const oneHome = [
      '2001:db8:1:2::1',
      '2001:db8:1:2:ffff:ffff:ffff:ffff',
      '2001:0DB8:0001:0002:0:0:0:9',
      '2001:db8:1:2::1%eth0',
    ];
    assert.deepEqual([...new Set(oneHome.map(networkOf))], ['2001:db8:1:2::/64']);
  });

  it('keeps two homes apart, and fills in the zeros that were left out', () => {
    assert.notEqual(networkOf('2001:db8:1:2::1'), networkOf('2001:db8:1:3::1'));
    assert.equal(networkOf('::1'), '0:0:0:0::/64');
    assert.equal(networkOf('2001:db8::1'), '2001:db8:0:0::/64');
    assert.equal(networkOf('2001::5:6:7:8:9'), '2001:0:0:5::/64');
  });
});

describe('the request limit', () => {
  it('counts every request without an address together', () => {
    const none = new Request('https://any.test/');
    const empty = new Request('https://any.test/', { headers: { [CLIENT_IP_HEADER]: '' } });
    assert.equal(clientNetwork(none), clientNetwork(empty));
  });

  it('says how long to wait, and never takes a try that it refuses', (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: 0 });
    assert.deepEqual([spendOfTwo('k'), spendOfTwo('k')], [null, null]);
    t.mock.timers.tick(20_000);
    assert.equal(spendOfTwo('k'), 40);
    t.mock.timers.tick(39_999);
    assert.equal(spendOfTwo('k'), 1);
    t.mock.timers.tick(1);
    assert.equal(spendOfTwo('k'), null, 'the refused tries kept the door shut');
  });

  it('gives a form the minutes and a program the seconds', () => {
    const { data, init } = tooManyTries(61);
    assert.deepEqual(data, { status: 'too-many-tries', minutes: 2 });
    assert.equal(init?.status, 429);
    assert.equal(new Headers(init?.headers).get('Retry-After'), '61');
  });

  it('forgets quiet callers when very many come, and keeps the busy ones', (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: 0 });
    for (let index = 0; index < 9999; index += 1) spendOfTwo(`quiet ${index}`);
    t.mock.timers.tick(59_000);
    assert.deepEqual([spendOfTwo('busy'), spendOfTwo('busy')], [null, null]);
    t.mock.timers.tick(1000);
    assert.equal(spendOfTwo('new'), null);
    assert.equal(spendOfTwo('busy'), 59, 'a busy caller was forgotten');
  });
});
