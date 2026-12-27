/**
 * No model writes the review calendar (DESIGN.md 9.5). Nothing of the model layer can load a module that writes the
 * review log, and no file of it calls the writer of a store that it was handed.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { chainTo, modulesFrom } from '../shell/module-graph';

const AI = fileURLToPath(new URL('../../../app/lib/ai/', import.meta.url));

const FILES = readdirSync(AI, { recursive: true, encoding: 'utf8' })
  .filter((file) => /\.tsx?$/u.test(file))
  .map((file) => 'app/lib/ai/' + file);

/** Where a review event is written to a database, and the code of the screens that writes one. */
const WRITERS = [
  'app/lib/store/review-log.ts',
  'app/lib/store/dexie-store.ts',
  'app/lib/store/memory.ts',
  'app/lib/store/app-store.ts',
  'app/components/practice/session/review-events.ts',
];

describe('the tutor writes nothing to the review log', () => {
  it('loads no writer of it from anywhere under app/lib/ai', () => {
    assert.ok(FILES.length > 40, 'the walk finds the model layer');
    const chains = FILES.flatMap((file) => {
      const found = modulesFrom(file);
      return WRITERS.filter((writer) => found.has(writer)).map((writer) => chainTo(writer, found));
    });
    assert.deepEqual(chains, []);
  });

  it('calls no writer of a store that it is handed', () => {
    const calls = FILES.filter((file) => /reviews\s*\.\s*(append|put|add)|\.append\(\s*event/u.test(readFileSync(join(AI, '../../..', file), 'utf8')));
    assert.deepEqual(calls, []);
  });
});
