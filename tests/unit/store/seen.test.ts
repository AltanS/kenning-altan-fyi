/** Which versions of a text its writer had in front of them. In doubt the answer is "not seen". */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { hasSeen, seenUpTo, seenWith, type Version } from '#app/lib/store/seen';
import { SYNC_LIMITS, type SeenVersions } from '#app/lib/sync/wire';

const version = (deviceId: string, lamport: number, seen?: SeenVersions): Version => (seen === undefined ? { deviceId, lamport } : { deviceId, lamport, seen });

/** The names that a chain of edits by these devices carries at its end. */
function chainOf(devices: readonly string[]): SeenVersions {
  return devices.reduce<SeenVersions>((seen, deviceId, index) => seenWith(version(deviceId, index + 1, seen)), {});
}

describe('what an edit has seen', () => {
  it('is the version on the screen and everything that one had seen', () => {
    const seen = seenWith(version('phone', 9, { laptop: [4], phone: [2] }));
    assert.deepEqual(seen, { phone: [9, 2], laptop: [4] });
    assert.equal(hasSeen(seen, version('laptop', 4)), true);
    assert.equal(hasSeen(seen, version('laptop', 3)), false, 'an earlier one of the same device is not among them');
    assert.equal(hasSeen(seen, version('tablet', 9)), false);
    assert.equal(hasSeen(seen, version('toString', 9)), false);
  });

  it('ends at the version on the screen when a newer one stands in the row by now', () => {
    assert.deepEqual(seenUpTo({ phone: [9, 2], laptop: [4] }, version('laptop', 4)), { laptop: [4], phone: [2] });
  });

  it('stays within the limits of the server, and the oldest names go first', () => {
    const long = chainOf(Array.from({ length: SYNC_LIMITS.seenVersions + 5 }, () => 'phone'));
    assert.equal(long['phone']?.length, SYNC_LIMITS.seenVersions);
    assert.deepEqual([hasSeen(long, version('phone', SYNC_LIMITS.seenVersions + 5)), hasSeen(long, version('phone', 5))], [true, false]);
    const many = chainOf(Array.from({ length: SYNC_LIMITS.seenDevices + 2 }, (_, index) => `device-${index}`));
    assert.equal(Object.keys(many).length, SYNC_LIMITS.seenDevices);
    assert.equal(Object.hasOwn(many, 'device-0'), false);
  });
});
