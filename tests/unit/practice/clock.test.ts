/** Practice plans its days with the clock that also stamps the edits, so both agree on what day it is. */
import assert from 'node:assert/strict';
import { it } from 'node:test';

import { readClock } from '#app/components/practice/learner/clock';
import { deviceClock } from '#app/lib/store/clock';
import { DAY_MS } from '#app/lib/tutor/types';

it('is the clock of the device until our server has said the time, and then the one of the server', () => {
  assert.equal(readClock().isConfirmed, false);
  const serverTime = Date.now() - 400 * DAY_MS;
  deviceClock.learnFrom(new Response(null, { headers: { Date: new Date(serverTime).toUTCString() } }));
  const { now, isConfirmed } = readClock();
  assert.equal(isConfirmed, true);
  assert.ok(Math.abs(now - serverTime) < 60_000, String(now - serverTime));
});
