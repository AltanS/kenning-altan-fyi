/**
 * The React side of the store where there is no browser: server rendering and prerendering.
 *
 * This file does NOT import fake-indexeddb, so IndexedDB is missing here as it is on the server. What the
 * hook does after hydration needs a browser and is not tested here.
 */
import { createElement, useCallback, type ReactElement } from 'react';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { renderToString } from 'react-dom/server';

import { createStore } from '#app/lib/store/dexie-store';
import { createMemoryStore } from '#app/lib/store/memory';
import type { Store, UseLive } from '#app/lib/store/ports';
import { isSameValue } from '#app/lib/store/same-value';
import { StoreProvider, useLive, useStore } from '#app/lib/store/use-live';
import { countingFold } from './fixtures';

/** Compiles only while the hook keeps the shape of the contract. */
const useLiveOfTheContract: UseLive = useLive;

let queries = 0;

function DueCount(): ReactElement {
  const store = useStore();
  const countDue = useCallback(() => {
    queries += 1;
    return store.cards.countDue(100);
  }, [store]);
  return createElement('p', null, `due: ${useLiveOfTheContract(countDue, 7)}`);
}

function render(store: Store): string {
  return renderToString(createElement(StoreProvider, { value: store }, createElement(DueCount)));
}

describe('a component that reads the store, on the server', () => {
  it('renders the initial answer and asks the store nothing', () => {
    assert.equal(globalThis.indexedDB, undefined, 'this test needs a runtime without IndexedDB');
    queries = 0;
    assert.equal(render(createStore({ fold: countingFold })), '<p>due: 7</p>');
    assert.equal(render(createMemoryStore({ fold: countingFold })), '<p>due: 7</p>');
    assert.equal(queries, 0);
  });

  it('gets a rejection when it calls the store all the same', async () => {
    // A rejection and not a throw: a caller that only has a `catch` on the promise must get it.
    const store = createStore({ fold: countingFold });
    await assert.rejects(store.rows.lists.list(), { name: 'MissingAPIError' });
    await assert.rejects(store.rows.lists.where('id', 'a'), { name: 'MissingAPIError' });
    await assert.rejects(store.cards.countDue(1), { name: 'MissingAPIError' });
    await assert.rejects(store.reviews.recent(1), { name: 'MissingAPIError' });
    await assert.rejects(store.device.unsentCount(), { name: 'MissingAPIError' });
  });

  it('names the missing provider', () => {
    assert.throws(() => renderToString(createElement(DueCount)), /StoreProvider/);
  });
});

describe('isSameValue, which decides whether a new answer renders', () => {
  it('reads equal rows, lists, maps and sets as the same', () => {
    assert.ok(isSameValue([{ id: 'a', from: null, body: { n: 1 } }], [{ id: 'a', from: null, body: { n: 1 } }]));
    assert.ok(isSameValue(new Map([['a', { n: 1 }]]), new Map([['a', { n: 1 }]])));
    assert.ok(isSameValue(new Set(['a']), new Set(['a'])));
    assert.ok(isSameValue(Number.NaN, Number.NaN));
  });

  it('sees every difference', () => {
    assert.equal(isSameValue([{ id: 'a' }], [{ id: 'b' }]), false);
    assert.equal(isSameValue([1, 2], [2, 1]), false);
    assert.equal(isSameValue([1], [1, 2]), false);
    assert.equal(isSameValue(new Map([['a', 1]]), new Map([['a', 2]])), false);
    assert.equal(isSameValue<{ a?: number; b?: number }>({ a: 1 }, { b: 1 }), false);
    assert.equal(isSameValue<number[] | null>(null, []), false);
    assert.equal(isSameValue<object>([], {}), false);
  });

  it('counts a type it cannot look into as changed, never as the same', () => {
    assert.equal(isSameValue(new Date(1), new Date(2)), false);
    assert.equal(isSameValue(new Date(1), new Date(1)), false);
  });
});
