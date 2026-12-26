/**
 * Dexie is imported only in app/lib/store, and there only on the way to `createStore`.
 *
 * A screen that imported Dexie would write rows without a stamp and without the dirty flag, and sync would
 * never send them. The second case keeps the database out of every screen: `use-live.ts` and `memory.ts` are
 * what screens and their tests import.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const STORE = 'app/lib/store';
const IMPORTS_DEXIE = /\bfrom\s*['"]dexie['"]|\bimport\s*\(?\s*['"]dexie['"]/;

function sourceFiles(directory: string): string[] {
  return readdirSync(`${REPO_ROOT}${directory}`, { recursive: true, encoding: 'utf8' })
    .filter((name) => /\.tsx?$/.test(name))
    .map((name) => posix.join(directory, name));
}

function read(path: string): string {
  return readFileSync(`${REPO_ROOT}${path}`, 'utf8');
}

/** `path` and every file of the store folder that it reaches through value imports. */
function reachableInStore(path: string, seen: Set<string> = new Set()): Set<string> {
  if (seen.has(path)) return seen;
  seen.add(path);
  for (const [, name] of read(path).matchAll(/^import (?!type\b)[^;]*?from '\.\/([\w-]+)';/gm)) {
    reachableInStore(`${STORE}/${name}.ts`, seen);
  }
  return seen;
}

describe('Dexie', () => {
  it('is imported by no file outside app/lib/store', () => {
    const files = [...sourceFiles('app'), ...sourceFiles('cli'), ...sourceFiles('drizzle')];
    const importers = files.filter((path) => IMPORTS_DEXIE.test(read(path)));
    assert.ok(importers.includes(`${STORE}/db.ts`), 'the check no longer finds the import it knows of');
    assert.deepEqual(importers.filter((path) => !path.startsWith(`${STORE}/`)), []);
  });

  it('gets an async function for every transaction', () => {
    // Without the word `async` Dexie does not see the `await`s inside, and the transaction can end between two of them.
    const calls = sourceFiles(STORE).flatMap((path) => [...read(path).matchAll(/\bdb\.transaction\((.*)$/gm)].map(([, rest]) => ({ path, rest: rest ?? '' })));
    assert.ok(calls.length > 10, 'the check no longer finds the calls');
    assert.deepEqual(calls.filter(({ rest }) => rest.includes('=>') && !rest.includes('async ')), []);
  });

  it('does not come along with the React hook or the in-memory store', () => {
    assert.ok(reachableInStore(`${STORE}/dexie-store.ts`).has(`${STORE}/db.ts`), 'the walk no longer follows imports');
    for (const entry of ['use-live', 'memory']) {
      const loaded = [...reachableInStore(`${STORE}/${entry}.ts`)];
      assert.deepEqual(loaded.filter((path) => IMPORTS_DEXIE.test(read(path))), [], entry);
    }
  });
});
