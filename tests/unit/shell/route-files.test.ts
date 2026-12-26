/** Which files the app document loads for an address, before the router starts. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { routeFilesOf } from '#app/lib/shell/route-files';

const manifest = {
  version: 'x',
  entry: { module: '/assets/entry.js' },
  routes: {
    root: { id: 'root', path: '', module: '/assets/root.js', hasLoader: true },
    app: { id: 'app', parentId: 'root', module: '/assets/app.js' },
    home: { id: 'home', parentId: 'app', index: true, module: '/assets/home.js' },
    notes: { id: 'notes', parentId: 'app', path: 'notes/:id', module: '/assets/note.js' },
    settings: { id: 'settings', parentId: 'app', path: 'settings', module: '/assets/settings.js' },
  },
};

describe('routeFilesOf', () => {
  it('are those of every route on the way to the screen, the outermost first', () => {
    assert.deepEqual(routeFilesOf({ manifest, pathname: '/settings' }), ['/assets/root.js', '/assets/app.js', '/assets/settings.js']);
    assert.deepEqual(routeFilesOf({ manifest, pathname: '/notes/7' }).at(-1), '/assets/note.js');
    assert.deepEqual(routeFilesOf({ manifest, pathname: '/' }).at(-1), '/assets/home.js');
  });

  it('are none for an address that no route has, which the router then says itself', () => {
    assert.deepEqual(routeFilesOf({ manifest, pathname: '/nowhere/at/all' }), []);
  });

  it('refuses a table that React Router has changed, so an upgrade cannot switch this off without a word', () => {
    assert.throws(() => routeFilesOf({ manifest: { routes: { root: { id: 'root' } } }, pathname: '/' }));
    assert.throws(() => routeFilesOf({ manifest: undefined, pathname: '/' }));
  });
});
