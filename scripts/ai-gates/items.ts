/** The test items of the uses that a run on the device measures, content/ai-tests/<feature>.<target>.json. Written by hand. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

import type { TutorMove } from '#app/lib/ai/tutor/ask-table';
import { LANGS, type Lang } from '#app/lib/lang';
import { talkSceneSchema } from './talk-scene';

export const ITEMS_DIR = join(import.meta.dirname, '../../content/ai-tests');

/** The names of the item files. They are older than the tutor and stay, because the kept runs hold them. */
export const FEATURES = ['explain-sentence', 'more-examples', 'talk', 'translate'] as const;
export type TestedFeature = (typeof FEATURES)[number];

export const MOVE_OF = {
  'explain-sentence': 'sentence-parts',
  'more-examples': 'more-examples',
  talk: 'talk-scene',
  translate: 'second-translation',
} as const satisfies Record<TestedFeature, TutorMove>;

const text = z.string().min(1);
const lang = z.enum(LANGS);
const head = { target: lang, seen: z.boolean(), source: text.optional() };

const sentenceItem = z.strictObject({ id: text, texts: z.strictObject({ de: text, en: text, es: text, tr: text }) });
const phraseItem = z.strictObject({
  id: text,
  phrase: text,
  meaning: z.partialRecord(lang, text),
  /** A JavaScript regular expression source, compiled with the flags "iu". */
  pattern: text,
  own: text.optional(),
  tuned: z.boolean().optional(),
});
const translationItem = z.strictObject({ id: text, text });
/** `talks`: each inner list is one talk, the learner's lines in order. */
const talkItem = z.strictObject({ id: text, scene: talkSceneSchema, talks: z.array(z.array(text).min(1)).min(1) });

export const itemFileSchema = z.discriminatedUnion('feature', [
  z.strictObject({ ...head, feature: z.literal('explain-sentence'), items: z.array(sentenceItem).min(1) }),
  z.strictObject({ ...head, feature: z.literal('more-examples'), items: z.array(phraseItem).min(1) }),
  z.strictObject({ ...head, feature: z.literal('translate'), items: z.array(translationItem).min(1) }),
  z.strictObject({ ...head, feature: z.literal('talk'), items: z.array(talkItem).min(1) }),
]);

export type ItemFile = z.infer<typeof itemFileSchema>;

/** Which source or explanation language is run against a target. null: the feature has none. */
const SOURCES = {
  'explain-sentence': { de: ['en', 'tr'], en: ['de', 'tr'], es: ['en', 'de'], tr: ['en', 'de'] },
  'more-examples': { de: [null], en: [null], es: [null], tr: [null] },
  talk: { de: [null], en: [null], es: [null], tr: [null] },
  translate: { de: ['tr'], en: [], es: [], tr: ['de'] },
} as const satisfies Record<TestedFeature, Record<Lang, readonly (Lang | null)[]>>;

export function sourcesOf(feature: TestedFeature, target: Lang): readonly (Lang | null)[] {
  return SOURCES[feature][target];
}

export function itemFilePath(feature: TestedFeature, target: Lang, dir = ITEMS_DIR): string {
  return join(dir, `${feature}.${target}.json`);
}

/** Throws when the file says another feature or target than its name, or holds one id twice. */
export function parseItemFile(json: string, expected: { feature: TestedFeature; target: Lang }): ItemFile {
  const file = itemFileSchema.parse(JSON.parse(json));
  if (file.feature !== expected.feature || file.target !== expected.target) {
    throw new Error(`Items of ${expected.feature}.${expected.target} say ${file.feature}.${file.target}.`);
  }
  const ids = file.items.map((item) => item.id);
  if (new Set(ids).size !== ids.length) throw new Error(`An item id of ${file.feature}.${file.target} stands twice.`);
  return file;
}

export function loadItems(feature: TestedFeature, target: Lang, dir = ITEMS_DIR): ItemFile {
  return parseItemFile(readFileSync(itemFilePath(feature, target, dir), 'utf8'), { feature, target });
}

/** Every item file that is there, narrowed by the two filters. */
export function listItemFiles(filter: { feature?: TestedFeature; target?: Lang; dir?: string }): ItemFile[] {
  const dir = filter.dir ?? ITEMS_DIR;
  if (!existsSync(dir)) throw new Error(`No items folder at ${dir}.`);
  const names = new Set(readdirSync(dir));
  return FEATURES.filter((feature) => filter.feature === undefined || feature === filter.feature).flatMap((feature) =>
    LANGS.filter((target) => filter.target === undefined || target === filter.target)
      .filter((target) => names.has(`${feature}.${target}.json`))
      .map((target) => loadItems(feature, target, dir)),
  );
}
