/**
 * Guard: every address in the shell contract has a route behind it.
 *
 * Express and the service worker answer each path of `APP_PATHS` with the shell
 * document, whatever `app/routes.ts` says. A path that is in the contract and
 * not in the tree therefore opens as a blank "not found" with status 200, which
 * no log and no uptime check would show.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { RouteConfigEntry } from '@react-router/dev/routes';

import { APP_PATHS } from '#app/lib/shell/contract';
import routes from '../../../app/routes';

/** Every address the config serves. A layout has no address of its own. */
function registeredPaths(entries: readonly RouteConfigEntry[]): string[] {
  return entries.flatMap((entry) => {
    const own = entry.index === true ? '/' : entry.path;
    const nested = registeredPaths(entry.children ?? []);
    return own === undefined ? nested : [own, ...nested];
  });
}

describe('the paths of the shell contract', () => {
  it('are all registered in app/routes.ts', () => {
    const registered = new Set(registeredPaths(routes));
    const missing = APP_PATHS.filter((path) => !registered.has(path));

    assert.deepEqual(missing, [], `No route serves: ${missing.join(', ')}.`);
  });
});
