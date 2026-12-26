/**
 * Guard: the static app has no server behind it.
 *
 * Express answers every address of `APP_PATHS` with one file. A route under
 * `_app` that exports a `loader` typechecks, builds and works while developing.
 * In production its page asks the server for route data, is told to load the
 * document again, gets the same file, and asks again. This test is the only
 * place where that shows before a reader sees it.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { APP_PATHS, SERVER_SCREENS } from '#app/lib/shell/contract';
import { readAppFile, serverExportsOf, servedRoutes } from './route-tree';

const APP_LAYOUT = 'routes/_app.tsx';

const appRoutes = servedRoutes().filter((route) => route.layouts.includes(APP_LAYOUT));

describe('the detector for server exports', () => {
  it('sees every way to export one', () => {
    assert.deepEqual(serverExportsOf('export async function loader() {}'), ['loader']);
    assert.deepEqual(serverExportsOf('export const action = 1;'), ['action']);
    assert.deepEqual(serverExportsOf("export { loader, meta } from './other';"), ['loader']);
  });

  it('leaves the browser half alone', () => {
    assert.deepEqual(serverExportsOf('export async function clientLoader() {} export const clientAction = 1;'), []);
  });
});

describe('the routes under _app', () => {
  it('are exactly the paths that Express answers with the shell', () => {
    assert.deepEqual(appRoutes.map((route) => route.path).toSorted(), APP_PATHS.toSorted());
  });

  it('export nothing that runs on a server', () => {
    const offenders = [APP_LAYOUT, ...appRoutes.map((route) => route.file)]
      .map((file) => ({ file, names: serverExportsOf(readAppFile(file)) }))
      .filter(({ names }) => names.length > 0);

    assert.deepEqual(offenders, [], 'A screen of the static app has no server. Read the device, or fetch from an /api/ route.');
  });
});

describe('the root', () => {
  it('has no loader, so no document carries server data', () => {
    const source = readAppFile('root.tsx');
    assert.ok(!serverExportsOf(source).includes('loader'));
    assert.doesNotMatch(source, /export\s+(?:async\s+)?(?:function|const)\s+clientLoader\b/);
  });
});

describe('the screens that wait for their move into the app', () => {
  const waiting = servedRoutes().filter((route) => SERVER_SCREENS.includes(route.path));

  it('are all served, outside the app', () => {
    assert.deepEqual(waiting.map((route) => route.path).toSorted(), SERVER_SCREENS.toSorted());
    assert.deepEqual(waiting.filter((route) => route.layouts.includes(APP_LAYOUT)), []);
  });

  it('still need a server. One that does not can move now', () => {
    const ready = waiting.filter((route) => serverExportsOf(readAppFile(route.file)).length === 0).map((route) => route.path);

    assert.deepEqual(
      ready,
      [],
      `${ready.join(', ')} no longer reads a loader. Take the path out of SERVER_SCREENS in app/lib/shell/contract.ts ` +
        'and move its route under _app in app/routes.ts.',
    );
  });
});
