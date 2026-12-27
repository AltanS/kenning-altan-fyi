/** The hash that the device computes is the one that the server has always stored. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { describe, it } from 'node:test';

import { sha256 } from '#app/lib/sha256';

const byNode = (text: string): string => createHash('sha256').update(text).digest('base64url');

describe('sha256', () => {
  it('is the hash of Node, for every length around one and two blocks', () => {
    for (let length = 0; length <= 130; length += 1) {
      const text = 'a'.repeat(length);
      assert.equal(sha256(text), byNode(text), `${length} letters`);
    }
  });

  it('counts bytes and not letters, also in a text as large as a course', () => {
    for (const text of ['Türkçe öğreniyorum, ığüşöç', '\u{1f600} und ß', JSON.stringify(Array.from({ length: 6_000 }, (_, index) => `gör${index}`))]) {
      assert.equal(sha256(text), byNode(text));
    }
  });
});
