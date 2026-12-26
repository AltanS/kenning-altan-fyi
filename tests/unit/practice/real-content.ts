/** The word list, the courses and the scenes of this repository, as the pages get them. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { buildLanguageContent, type LanguageContent } from '#app/components/practice/content/language-content';
import type { Concept } from '#app/lib/dictionary/contracts';
import type { Lang } from '#app/lib/lang';
import { parseLexicon } from '#app/lib/page/content-packs';
import type { CoursePack, Scene, Unit } from '#app/lib/tutor/types';
import { loadCorpus } from '../../../scripts/content/load.ts';

const CONTENT = join(import.meta.dirname, '../../../content');
const WORDS = join(CONTENT, 'lexicon/concepts');

export const concepts: readonly Concept[] = readdirSync(WORDS).flatMap(
  (name) =>
    parseLexicon({
      schema: 1,
      version: 'test',
      concepts: JSON.parse(readFileSync(join(WORDS, name), 'utf8')),
      phrases: [],
    }).concepts,
);
const units: readonly Unit[] = loadCorpus(join(CONTENT, 'course')).units.map(({ value }) => value);
const scenes: readonly Scene[] = loadCorpus(join(CONTENT, 'scenes')).scenes.map(({ value }) => value);

export function realContent(lang: Lang): LanguageContent {
  const pack: CoursePack = {
    schema: 1,
    lang,
    version: 'test',
    units: units.filter((unit) => unit.lang === lang).toSorted((a, b) => a.order - b.order),
    tags: [],
    scenes: scenes.filter((scene) => scene.lang === lang),
  };
  return buildLanguageContent({ lang, course: { state: 'ready', pack }, concepts });
}
