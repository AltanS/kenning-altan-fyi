/**
 * Writes the reading page of one feature and language pair, for a fluent person. See read-page.ts.
 *
 *   read.ts --blind c/blind.json [d/blind.json] --feature explain-sentence --lang de [--from en] --out <folder>
 *
 * --blind takes the export of every run that should be read, their numbers must differ (blind.ts --first). --from is
 * the source or explanation language, needed for explain-sentence and translate and refused for talk and
 * more-examples. Outputs that show the same text are one screen, and its verdict counts for each of them. The page
 * saves verdicts-<name>.json, which score.ts takes with --reader.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

import type { ModelFeature } from '#app/lib/ai/contracts';
import { LANGS, type Lang } from '#app/lib/lang';
import { must, one, parseFlags } from './args';
import { blindSchema, type Blind } from './blind';
import { FEATURES } from './items';
import { JOBS } from './judge';
import { readerPage } from './read-page';

/** One output of one blind export. The saved file has one answer for each. */
export interface Place {
  n: number;
  letter: 'A' | 'B';
  /** Only for a talk: which turn the judged partner line answers, from 0. */
  line?: number;
}

/** A sentence, its translation and the matched parts as [words of the sentence, words of the translation]. */
export interface Matched {
  text: string;
  translation: string;
  parts: [string, string][];
}

export interface Screen {
  places: Place[];
  given: string;
  output: string;
  /** Only for explain-sentence, which is shown as the app shows it. */
  matched?: Matched;
}

export interface Selection {
  feature: ModelFeature;
  lang: Lang;
  source: Lang | null;
}

type Item = Blind['items'][number];
type Turn = Exclude<NonNullable<Item['A']>, string>[number];

const HAS_SOURCE = {
  'explain-sentence': true,
  'more-examples': false,
  talk: false,
  translate: true,
} as const satisfies Record<ModelFeature, boolean>;

/** A silent partner leaves only the learner's line in the dialogue. */
function spoken({ learner, partner }: Turn): string[] {
  return partner === null ? [`Learner: ${learner}`] : [`Learner: ${learner}`, `Partner: ${partner}`];
}

/** "German: a sentence" without its label. */
function unlabelled(line: string, n: number): string {
  const at = line.indexOf(': ');
  if (at < 0) throw new Error(`Item ${n} has a line without a language: ${line}`);
  return line.slice(at + 2);
}

function partOf(line: string, n: number): [string, string] {
  const at = line.indexOf(' = ');
  if (at < 0) throw new Error(`Item ${n} has a part without " = ": ${line}`);
  return [line.slice(0, at), line.slice(at + 3)];
}

function matchedOf(n: number, given: string, output: string): Matched {
  const [text, translation, ...rest] = given.split('\n');
  if (translation === undefined || rest.length > 0) throw new Error(`Item ${n} needs a sentence and a translation.`);
  return {
    text: unlabelled(text, n),
    translation: unlabelled(translation, n),
    parts: output.split('\n').map((line) => partOf(line, n)),
  };
}

function screensOfContent(item: Item, letter: 'A' | 'B'): Screen[] {
  const content = item[letter];
  const { n, feature, given } = item;
  if (content === null || content === undefined) return [];
  if (Array.isArray(content)) {
    if (!(given instanceof Object)) throw new Error(`Item ${n} has turns and no card.`);
    const card = [`Role: ${given.role}`, 'Card:', ...given.facts.map((fact) => `- ${fact}`), ''];
    return content.flatMap((turn, line) => {
      if (turn.partner === null) return [];
      const before = content.slice(0, line).flatMap((earlier) => spoken(earlier));
      const dialogue = [`Partner: ${given.opening}`, ...before, `Learner: ${turn.learner}`];
      return [{ places: [{ n, letter, line }], given: [...card, ...dialogue].join('\n'), output: turn.partner }];
    });
  }
  if (given instanceof Object) throw new Error(`Item ${n} has a card and no turns.`);
  const screen = { places: [{ n, letter }], given, output: content };
  if (feature !== 'explain-sentence') return [screen];
  return [{ ...screen, matched: matchedOf(n, given, content) }];
}

function assertOwnNumbers(blinds: readonly Blind[]): void {
  const seen = new Set<number>();
  for (const { n } of blinds.flatMap((blind) => blind.items)) {
    if (seen.has(n)) throw new Error(`Two blind files have an item ${n}. Export again with blind.ts --first.`);
    seen.add(n);
  }
}

/** Equal screens become one with all places. Screens of one "given" stand together, in the order of the export. */
function merged(screens: readonly Screen[]): Screen[] {
  const groups = new Map<string, Map<string, Screen>>();
  for (const screen of screens) {
    const group = groups.get(screen.given) ?? new Map<string, Screen>();
    groups.set(screen.given, group);
    const known = group.get(screen.output);
    if (known === undefined) {
      group.set(screen.output, screen);
      continue;
    }
    // The screens are made by this run of screensOf, so nobody else holds them.
    known.places.push(...screen.places);
  }
  return [...groups.values()].flatMap((group) => Array.from(group.values()));
}

/** A refused output has nothing to judge and gets no screen. */
export function screensOf(blinds: readonly Blind[], { feature, lang, source }: Selection): Screen[] {
  assertOwnNumbers(blinds);
  const screens = blinds
    .flatMap((blind) => blind.items)
    .filter((item) => item.feature === feature && item.target === lang && item.source === source)
    .flatMap((item) => (['A', 'B'] as const).flatMap((letter) => screensOfContent(item, letter)));
  return merged(screens);
}

/** "parts-de-from-en", the name of the page and of the file it saves. */
export function pageName({ feature, lang, source }: Selection): string {
  return [JOBS[feature], lang, ...(source === null ? [] : ['from', source])].join('-');
}

export function selectionOf(flags: Map<string, string[]>): Selection {
  const feature = z.enum(FEATURES).parse(must(flags, 'feature'));
  const lang = z.enum(LANGS).parse(must(flags, 'lang'));
  const from = one(flags, 'from');
  if (HAS_SOURCE[feature] && from === undefined) throw new Error(`--from is needed for ${feature}.`);
  if (!HAS_SOURCE[feature] && from !== undefined) throw new Error(`--from does not go with ${feature}.`);
  return { feature, lang, source: from === undefined ? null : z.enum(LANGS).parse(from) };
}

function write(argv: readonly string[]): void {
  const flags = parseFlags(argv, ['blind', 'feature', 'lang', 'from', 'out']);
  const paths = flags.get('blind') ?? [];
  if (paths.length === 0) throw new Error('--blind is needed.');
  const texts = paths.map((path) => readFileSync(path, 'utf8'));
  const blinds = texts.map((text) => blindSchema.parse(JSON.parse(text)));
  const selection = selectionOf(flags);
  const out = must(flags, 'out');
  const screens = screensOf(blinds, selection);
  const name = pageName(selection);
  if (screens.length === 0) throw new Error(`No outputs for ${name} in these blind files.`);
  // Other blind files have other numbers, so their answers are kept apart.
  const id = createHash('sha256')
    .update(JSON.stringify([texts, selection]))
    .digest('hex')
    .slice(0, 16);
  const help = blinds.map((blind) => blind.instructions.features[selection.feature]).find((text) => text !== undefined);
  mkdirSync(out, { recursive: true });
  const path = join(out, `read-${name}.html`);
  writeFileSync(path, readerPage({ ...selection, screens, name, id, help: help ?? '' }));
  console.log(`${screens.length} screens in ${path}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) write(process.argv.slice(2));
