/** A file that a deploy has taken away is told to the reader by the update ribbon, at once and until the page loads again. */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { noticeMissingPart } from '#app/lib/shell/missing-part';
import { getUpdateSnapshot, ribbonState, subscribeUpdateStatus } from '#app/lib/update-store';

const realFetch = globalThis.fetch;
const realDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');

before(() => {
  globalThis.fetch = async () => new Response(null, { status: 503 });
  Object.defineProperty(globalThis, 'document', {
    value: { hidden: false, addEventListener: () => undefined, removeEventListener: () => undefined },
    configurable: true,
  });
});
after(() => {
  globalThis.fetch = realFetch;
  if (realDocument === undefined) Reflect.deleteProperty(globalThis, 'document');
  if (realDocument !== undefined) Object.defineProperty(globalThis, 'document', realDocument);
});

const state = (): string => ribbonState(getUpdateSnapshot());

describe('the ribbon and a missing file', () => {
  it('is quiet until a file is missing, and then asks for the reload without waiting for a poll', () => {
    const stop = subscribeUpdateStatus(() => undefined);
    assert.equal(state(), 'none');
    noticeMissingPart();
    assert.equal(state(), 'newer-bundle');
    stop();
  });

  it('also says it when the ribbon comes to the page after the file went missing', () => {
    const stop = subscribeUpdateStatus(() => undefined);
    assert.equal(state(), 'newer-bundle');
    stop();
  });
});
