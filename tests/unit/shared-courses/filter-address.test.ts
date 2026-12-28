/** The list shows the language that is learned now, unless the address names another one. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { addressAfter, addressAfterSwitch } from '#app/components/shared-courses/filter-address';
import { ALL, readFilters } from '#app/lib/shared-courses/list-filters';

const at = (address: string) => new URLSearchParams(address);

describe('the address of the list', () => {
  it('follows the sidebar again once the language that is learned is chosen', () => {
    const next = addressAfter(at('lang=all&level=B1&page=3'), { name: 'lang', value: 'tr' }, 'tr');
    assert.equal(next.toString(), 'level=B1');
    assert.equal(readFilters(next, { lang: 'es', explainIn: 'en' }).lang, 'es');
  });

  it('keeps another language, and the choice of all of them', () => {
    assert.equal(addressAfter(at(''), { name: 'lang', value: 'es' }, 'tr').get('lang'), 'es');
    const all = addressAfter(at(''), { name: 'lang', value: ALL }, 'tr');
    assert.equal(readFilters(all, { lang: 'tr', explainIn: 'en' }).lang, undefined);
  });

  it('starts at the first page after a switch, but not when the address names the language', () => {
    assert.equal(addressAfterSwitch(at('level=B1&page=3')).toString(), 'level=B1');
    assert.equal(addressAfterSwitch(at('lang=es&page=3')).get('page'), '3');
  });
});
