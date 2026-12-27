/** The cookies of the old app go at the start of the page, and no other cookie does. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { it } from 'node:test';

import { forgetOldCookies } from '#app/lib/shell/old-cookies';

it('takes the two cookies of the old app away, with the path they were written with', () => {
  const written: string[] = [];
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: Object.defineProperty({}, 'cookie', { set: (text: string) => void written.push(text) }),
  });
  forgetOldCookies();
  assert.deepEqual(written, ['translate-pair=; Path=/; Max-Age=0; SameSite=Lax', 'device-dict=; Path=/; Max-Age=0; SameSite=Lax']);
});

it('is called at the start of every page', () => {
  assert.match(readFileSync('app/entry.client.tsx', 'utf8'), /^forgetOldCookies\(\);$/m);
});
