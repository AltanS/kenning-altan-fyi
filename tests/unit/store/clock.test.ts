/** What time it is, on a device whose own clock can be wrong by years. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createDeviceClock } from '#app/lib/store/clock';
import { DAY_MS } from '#app/lib/tutor/types';
import { NOW } from './fixtures';

const YEARS = 730 * DAY_MS;

function answerAt(time: number): Response {
  return new Response(null, { headers: { Date: new Date(time).toUTCString() } });
}

function storageIn(values: Map<string, string>) {
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => void values.set(key, value) };
}

describe('the clock of a device', () => {
  it('counts as not confirmed until the server has answered', () => {
    const clock = createDeviceClock({ storage: () => null, deviceNow: () => NOW + YEARS });
    assert.deepEqual([clock.isConfirmed(), clock.now(), clock.offsetMs()], [false, NOW + YEARS, null]);
    clock.learnFrom(answerAt(NOW));
    assert.deepEqual([clock.isConfirmed(), clock.now(), clock.offsetMs()], [true, NOW, -YEARS]);
  });

  it('learns nothing from an answer without a date', () => {
    const clock = createDeviceClock({ storage: () => null, deviceNow: () => NOW });
    clock.learnFrom(new Response(null));
    assert.equal(clock.isConfirmed(), false);
  });

  it('stays confirmed for a day, also on the next page, and not after somebody turned it back', () => {
    const values = new Map<string, string>();
    let deviceNow = NOW;
    const page = () => createDeviceClock({ storage: () => storageIn(values), deviceNow: () => deviceNow });
    page().learnFrom(answerAt(NOW));
    const confirmedAt = [DAY_MS, DAY_MS + 1, -1].map((later) => {
      deviceNow = NOW + later;
      return page().isConfirmed();
    });
    assert.deepEqual(confirmedAt, [true, false, false]);
  });

  it('gives an earlier moment its right time, and never a time that is still to come', () => {
    let deviceNow = NOW + YEARS;
    const clock = createDeviceClock({ storage: () => null, deviceNow: () => deviceNow });
    clock.learnFrom(answerAt(NOW));
    assert.equal(clock.correct(NOW + YEARS - 5000), NOW - 5000);
    // The reader has set the clock right in the meantime, so nobody knows any more by how much it was wrong.
    deviceNow = NOW;
    clock.learnFrom(answerAt(NOW));
    assert.equal(clock.correct(NOW + YEARS), NOW);
  });

  it('works in a browser that keeps nothing, and with nonsense in the storage', () => {
    const blocked = createDeviceClock({
      storage: () => ({
        getItem: () => {
          throw new Error('blocked');
        },
        setItem: () => {
          throw new Error('blocked');
        },
      }),
      deviceNow: () => NOW,
    });
    blocked.learnFrom(answerAt(NOW));
    assert.equal(blocked.isConfirmed(), true);
    const nonsense = createDeviceClock({ storage: () => ({ getItem: () => '{"offsetMs":"x"}', setItem: () => undefined }), deviceNow: () => NOW });
    assert.equal(nonsense.isConfirmed(), false);
  });
});
