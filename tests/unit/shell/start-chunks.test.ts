/** Which modules belong to the first screen. A module that slips in is loaded by every visitor before the first word. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { importedBy } from '../../../scripts/start-chunks';

const IMPORTS = new Map([
  ['entry', ['root', 'react']],
  ['root', ['react', 'menu']],
  ['menu', ['icon', 'root']],
  ['engine', ['wasm']],
]);

describe('importedBy', () => {
  it('finds everything behind the start files, also in a circle, and nothing else', () => {
    const found = importedBy({ starts: ['entry'], importsOf: (id) => IMPORTS.get(id) ?? [] });
    assert.deepEqual([...found].toSorted(), ['entry', 'icon', 'menu', 'react', 'root']);
  });
});
