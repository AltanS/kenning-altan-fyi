/**
 * Which mobile tab lights up for a URL, and which row of the sidebar.
 *
 * The bar has three places. The rule for it is `tabOf` of the shell contract, and
 * a screen that belongs to no place lights nothing. The sidebar and the drawer
 * carry more rows, so they look for a row of their own first.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { activeNavigationHref, activeTabHref, primaryNavigationItems } from '#app/components/app-sidebar';
import { TABS } from '#app/lib/shell/contract';

describe('the tab bar', () => {
  it('carries the three places of the contract, in its order', () => {
    assert.deepEqual(
      primaryNavigationItems.map((item) => ({ id: item.tab, to: item.to })),
      TABS.map(({ id, to }) => ({ id, to })),
    );
  });
});

describe('activeTabHref', () => {
  it('lights Translate only for the root', () => {
    assert.equal(activeTabHref('/'), '/');
    assert.equal(activeTabHref('/entry/42'), null);
  });

  it('lights Practice for /practice, /grammar, /vocabulary, /talk, and their subpaths', () => {
    for (const path of ['/practice', '/grammar', '/vocabulary', '/vocabulary/food', '/talk', '/practice/course', '/practice/course/a1-4']) {
      assert.equal(activeTabHref(path), '/practice', path);
    }
  });

  it('lights Notebook for what the reader has kept', () => {
    for (const path of ['/history', '/saved', '/notes', '/notes/abc']) {
      assert.equal(activeTabHref(path), '/history', path);
    }
  });

  it('lights no tab on a full page and on a page the bar does not carry', () => {
    for (const path of ['/practice/session', '/practice/talk/cafe', '/settings', '/attribution']) {
      assert.equal(activeTabHref(path), null, path);
    }
  });

  it('does not treat a lookalike prefix as a place', () => {
    for (const path of ['/practices', '/grammars', '/vocabularys', '/talks', '/notesbook']) {
      assert.equal(activeTabHref(path), null, path);
    }
  });
});

describe('activeNavigationHref', () => {
  it('lights the row of a screen that has one', () => {
    assert.equal(activeNavigationHref('/settings'), '/settings');
    assert.equal(activeNavigationHref('/account'), '/account');
    assert.equal(activeNavigationHref('/super/courses'), '/super');
  });

  it('lights the place of a screen that has no row', () => {
    assert.equal(activeNavigationHref('/saved'), '/history');
    for (const path of ['/grammar', '/vocabulary', '/vocabulary/food', '/talk', '/practice/course']) {
      assert.equal(activeNavigationHref(path), '/practice', path);
    }
  });
});
