/**
 * Old addresses that hold typed text in the query.
 *
 * Bookmarks and shared links still have them. The text has to move into the
 * fragment before anything runs, because the query goes to the server with every
 * reload and the fragment never does.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { readFragment } from '#app/lib/shell/contract';
import { addressToday, addressWithFragment, redirectTarget } from '#app/lib/shell/old-address';

/** What the translate screen reads out of the new address. */
function screenReads(address: string | null): ReturnType<typeof readFragment> {
  assert.ok(address !== null, 'the address was not rewritten');
  const { pathname, search, hash } = new URL(address, 'https://kenning.example.test');
  assert.equal(pathname, '/');
  assert.equal(search, '', 'typed text is still in the part that the server sees');
  return readFragment(hash);
}

describe('an old translate address', () => {
  for (const pathname of ['/', '/translate', '/search']) {
    it(`moves the text of ${pathname}?q= into the fragment, with its languages`, () => {
      const address = addressWithFragment({ pathname, search: '?q=Haus&from=de&to=en' });
      assert.deepEqual(screenReads(address), { q: 'Haus', from: 'de', to: 'en' });
    });
  }

  it('keeps every character of the text', () => {
    const q = 'çok güzel & "50 %" #1?';
    const address = addressWithFragment({ pathname: '/', search: `?${new URLSearchParams({ q }).toString()}` });
    assert.equal(screenReads(address).q, q);
  });

  it('detects the source and picks no target when a language is missing or not one of ours', () => {
    const missing = addressWithFragment({ pathname: '/', search: '?q=Haus' });
    assert.deepEqual(screenReads(missing), { q: 'Haus', from: 'detect', to: null });

    const unknown = addressWithFragment({ pathname: '/translate', search: '?q=Haus&from=xx&to=klingon' });
    assert.deepEqual(screenReads(unknown), { q: 'Haus', from: 'detect', to: null });
  });

  it('opens the empty screen for an empty text', () => {
    assert.equal(screenReads(addressWithFragment({ pathname: '/', search: '?q=&from=de' })).q, '');
  });

  it('drops everything that is not the text or a language', () => {
    const address = addressWithFragment({ pathname: '/', search: '?q=Haus&utm_source=mail&next=/account' });
    assert.doesNotMatch(address ?? '', /utm_source|next/);
  });
});

describe('an address without typed text', () => {
  it('is left as it is', () => {
    for (const pathname of ['/', '/translate', '/search']) {
      assert.equal(addressWithFragment({ pathname, search: '' }), null, pathname);
      assert.equal(addressWithFragment({ pathname, search: '?from=de&to=en' }), null, pathname);
    }
  });

  it('is every other screen, also when its query has a q', () => {
    assert.equal(addressWithFragment({ pathname: '/saved', search: '?q=Haus' }), null);
    assert.equal(addressWithFragment({ pathname: '/account', search: '?q=Haus' }), null);
  });
});

describe('redirectTarget', () => {
  it('names the screen that took over, and nothing for a screen of today', () => {
    assert.equal(redirectTarget('/translate'), '/');
    assert.equal(redirectTarget('/rooms/abc-123'), '/notes');
    assert.equal(redirectTarget('/practice'), null);
    assert.equal(redirectTarget('/nowhere'), null);
  });
});

function today(pathname: string, hash = ''): string {
  return addressToday({ pathname, hash });
}

describe('addressToday', () => {
  it('opens the notebook with the list of an old link chosen', () => {
    assert.equal(today('/lists/1d35a10c-8fe3-4f86-a8e8-f8fa9f8e99bf'), '/saved#list=1d35a10c-8fe3-4f86-a8e8-f8fa9f8e99bf');
    assert.equal(today('/lists'), '/saved');
    assert.equal(today('/favourites'), '/saved');
  });

  it('sends the old explanations and rooms to the notes', () => {
    for (const pathname of ['/explanations', '/explanations/12', '/rooms', '/rooms/7']) assert.equal(today(pathname), '/notes', pathname);
  });

  it('keeps typed text in the fragment on the way to the translate screen', () => {
    assert.equal(today('/translate', '#q=Haus&from=de'), '/#q=Haus&from=de');
    assert.equal(today('/explain'), '/');
  });
});
