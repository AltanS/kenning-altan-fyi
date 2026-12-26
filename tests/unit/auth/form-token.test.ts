/**
 * The token of the sign-up form: signed here, and only good for a while.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { issueFormToken, readFormToken } from '#app/middleware/form-token.server';

const issued = new Date('2026-12-01T12:00:00.000Z');
const SECOND_MS = 1000;
const HOUR_MS = 3600 * SECOND_MS;

function after(ms: number): Date {
  return new Date(issued.getTime() + ms);
}

describe('the form token', () => {
  it('is good between three seconds and one hour after it was made', () => {
    const token = issueFormToken(issued);
    for (const age of [3 * SECOND_MS, HOUR_MS]) {
      assert.deepEqual(readFormToken(token, after(age))?.issuedAt, issued, `refused after ${age} ms`);
    }
    for (const age of [-1, 0, 3 * SECOND_MS - 1, HOUR_MS + 1]) {
      assert.equal(readFormToken(token, after(age)), null, `accepted after ${age} ms`);
    }
  });

  it('has a name of its own, so that it can be counted', () => {
    const ids = [issueFormToken(issued), issueFormToken(issued)].map((token) => readFormToken(token, after(HOUR_MS))?.id);
    assert.equal(new Set(ids).size, 2);
  });

  it('cannot be written or changed by anybody else', () => {
    const [time = '', id = '', signature = ''] = issueFormToken(issued).split('.');
    const younger = String(Number(time) + HOUR_MS);
    const forged = [
      '',
      'a.b.c',
      `${time}.${id}`,
      `${younger}.${id}.${signature}`,
      `${time}.${crypto.randomUUID()}.${signature}`,
      `${time}.${id}.${'0'.repeat(64)}`,
      `${time}.${id}.${signature.slice(1)}`,
    ];
    for (const token of forged) assert.equal(readFormToken(token, after(HOUR_MS)), null, `accepted "${token}"`);
  });
});
