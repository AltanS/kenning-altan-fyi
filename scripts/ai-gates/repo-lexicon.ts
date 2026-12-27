/** The word list of this repository, for a script that asks a model the way the app does. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

import { createLexicon, type Lexicon } from '#app/lib/dictionary/lexicon';
import { conceptSchema } from '../../content/schema';

const CONCEPTS = join(import.meta.dirname, '../../content/lexicon/concepts');

let made: Lexicon | null = null;

export function repoLexicon(): Lexicon {
  made ??= createLexicon({
    schema: 1,
    version: 'repository',
    phrases: [],
    concepts: readdirSync(CONCEPTS).flatMap((name) =>
      z.array(conceptSchema).parse(JSON.parse(readFileSync(join(CONCEPTS, name), 'utf8'))),
    ),
  });
  return made;
}
