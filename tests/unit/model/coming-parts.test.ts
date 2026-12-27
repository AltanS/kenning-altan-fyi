/**
 * The parts of the tutor that are still with another hand. Each case FAILS while its stand-in is in the build, and that
 * is what it is for. The hand that brings the part takes the "todo" off its case. No release while a case is open.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { COMING_PARTS, NotHereYet } from '#app/components/model/coming-parts';

/** The real part may well fail in Node, where there is no database and no microphone. Only the stand-in counts. */
async function assertIsHere(call: Promise<object | string | null>): Promise<void> {
  const [end] = await Promise.allSettled([call]);
  if (end.status === 'rejected') assert.ok(!(end.reason instanceof NotHereYet), String(end.reason));
}

describe('no stand-in is left in the tutor', () => {
  it('PRACTICE: the talk that is kept for a reload', { todo: 'PRACTICE' }, async () => {
    await assertIsHere(COMING_PARTS.talkDrafts('kenning-test').read());
  });

  it('PRACTICE: speech in', { todo: 'PRACTICE' }, async () => {
    await assertIsHere(COMING_PARTS.createSpeechIn().status('tr'));
  });
});
