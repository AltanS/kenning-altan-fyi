import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { z } from 'zod';

import { LATER_SENSES } from '../../../scripts/content/pack/build';

const FOLDER = 'content/lexicon/concepts';
const conceptIds = readdirSync(FOLDER).flatMap((name) =>
  z
    .array(z.object({ id: z.string() }))
    .parse(JSON.parse(readFileSync(`${FOLDER}/${name}`, 'utf8')))
    .map(({ id }) => id),
);

describe('the order of senses', () => {
  it('names only concepts of the word list, each once', () => {
    const known = new Set(conceptIds);
    assert.deepEqual(
      LATER_SENSES.filter((id) => !known.has(id)),
      [],
    );
    assert.equal(new Set(LATER_SENSES).size, LATER_SENSES.length);
  });
});
