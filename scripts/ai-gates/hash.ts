/**
 * What a test result is tied to: the way of asking, and the test items. The code is hashed as its syntax tree, so a
 * comment or the formatter makes no result old.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseSync } from 'vite';
import { z } from 'zod';

import { askHashKey } from '#app/lib/ai/tutor/ask-hash-key';
import { ASK_TABLE, MODEL_CLASSES, MODEL_ROWS, TUTOR_MOVES, type AskStyle, type ModelClass, type TutorMove } from '#app/lib/ai/tutor/ask-table';
import type { Lang } from '#app/lib/lang';
import { ITEMS_DIR, itemFilePath, MOVE_OF, type TestedFeature } from './items';

export const REPO_DIR = join(import.meta.dirname, '../..');

const TUTOR = 'app/lib/ai/tutor';
const FEATURES = 'app/lib/ai/features';

/** The files that build what the model reads in a talk. Which one it is depends on the way of its row. */
const TALK_BUILDER = {
  guided: { 'talk-scene': `${TUTOR}/talk/guided.ts`, 'talk-free': `${TUTOR}/talk/guided.ts` },
  plain: { 'talk-scene': `${TUTOR}/talk/plain-prompt.ts`, 'talk-free': `${TUTOR}/talk/free-prompt.ts` },
} as const;

/** The three uses that were there before the tutor, until each one has its builder in moves/. */
const BEFORE: ReadonlyMap<TutorMove, string> = new Map([
  ['sentence-parts', `${FEATURES}/explain-sentence.ts`],
  ['more-examples', `${FEATURES}/more-examples.ts`],
  ['second-translation', `${FEATURES}/translate.ts`],
] as const);

/**
 * Only the builders and what they take from each other. The guards of a row are hashed by name with the row: a new
 * guard is another way of asking, and a repaired one makes no run of last week untrue.
 */
const COUNTED = [`${TUTOR}/moves/`, `${TUTOR}/talk/`, `${FEATURES}/`];
/** About which model it is and what its results say. */
const LEFT_OUT = new Set([`${FEATURES}/feature.ts`]);

const isCounted = (path: string): boolean => COUNTED.some((folder) => path.startsWith(folder)) && !LEFT_OUT.has(path);

/** Paths are relative to the repository, so a test can hand in changed sources. */
export interface Sources {
  read(path: string): string;
  has(path: string): boolean;
}

export function repoSources(root = REPO_DIR): Sources {
  return {
    read: (path) => readFileSync(join(root, path), 'utf8'),
    has: (path) => existsSync(join(root, path)),
  };
}

function builderOf({ move, style }: { move: TutorMove; style: AskStyle }, sources: Sources): string[] {
  if (style.way !== null && (move === 'talk-scene' || move === 'talk-free')) return [TALK_BUILDER[style.way][move]];
  const known = [`${TUTOR}/moves/${move}.ts`, BEFORE.get(move)].filter((path) => path !== undefined);
  return known.filter((path) => sources.has(path)).slice(0, 1);
}

/** Where a node stands and how a value was typed say nothing about what the code does. */
const LAYOUT_KEYS = new Set(['start', 'end', 'loc', 'range', 'raw', 'comments']);

/** Types are gone before the code runs, and a file that moved asks nothing else. */
const silent = z.union([
  z.looseObject({ type: z.literal('ImportDeclaration') }),
  z.looseObject({ type: z.enum(['TSInterfaceDeclaration', 'TSTypeAliasDeclaration']) }),
  z.looseObject({ importKind: z.literal('type') }),
  z.looseObject({ exportKind: z.literal('type') }),
]);
const typeOnly = z.union([z.looseObject({ importKind: z.literal('type') }), z.looseObject({ exportKind: z.literal('type') })]);

const fromFile = z.looseObject({
  type: z.enum(['ImportDeclaration', 'ExportNamedDeclaration', 'ExportAllDeclaration']),
  source: z.looseObject({ value: z.string() }),
  specifiers: z.array(z.unknown()).optional(),
});

interface Parsed {
  syntax: string;
  /** What the file takes from other files when it runs. */
  imports: string[];
}

function parse(path: string, code: string): Parsed {
  const { program, errors } = parseSync(path, code, { preserveParens: false });
  if (errors.length > 0) throw new Error(`${path} does not parse: ${errors[0]?.message}`);
  const syntax = JSON.stringify(program, (key, value) => {
    if (LAYOUT_KEYS.has(key)) return undefined;
    if (Array.isArray(value)) return value.filter((node) => !silent.safeParse(node).success);
    // JSON has no bigint.
    return Object(value) instanceof BigInt ? `${value}n` : value;
  });
  const imports = program.body.flatMap((node) => {
    const read = fromFile.safeParse(node).data;
    if (read === undefined || typeOnly.safeParse(node).success) return [];
    const names = read.specifiers ?? [];
    const isOnlyTypes = names.length > 0 && names.every((name) => typeOnly.safeParse(name).success);
    return isOnlyTypes ? [] : [read.source.value];
  });
  return { syntax, imports };
}

/** null: a library. */
function baseOf(from: string, name: string): string | null {
  if (name.startsWith('#app/')) return name.replace('#app/', 'app/');
  return name.startsWith('.') ? join(dirname(from), name) : null;
}

/** null: a library, or data and no code, or nothing that builds a prompt. */
function resolved(from: string, name: string, sources: Sources): string | null {
  const base = baseOf(from, name);
  if (base === null || base.endsWith('.json')) return null;
  const path = [base, `${base}.ts`, `${base}/index.ts`].find((candidate) => candidate.endsWith('.ts') && sources.has(candidate));
  if (path === undefined) throw new Error(`${from} imports ${name}, and there is no such file.`);
  return isCounted(path) ? path : null;
}

/** The files behind the entries, over every import that runs. */
function filesBehind(entries: readonly string[], sources: Sources): Map<string, string> {
  const found = new Map<string, string>();
  const open = [...entries];
  for (const path of open) {
    if (found.has(path)) continue;
    const { syntax, imports } = parse(path, sources.read(path));
    found.set(path, stableText(syntax));
    // The loop also visits what is added while it runs.
    open.push(...imports.map((name) => resolved(path, name, sources)).filter((next) => next !== null));
  }
  return found;
}

/** One text for one value, whatever the order of the keys was. */
function stableText(json: string): string {
  return JSON.stringify(
    JSON.parse(json, (_key, value) =>
      value instanceof Object && !Array.isArray(value) ?
        Object.fromEntries(Object.entries(value).toSorted(([a], [b]) => (a < b ? -1 : 1)))
      : value,
    ),
  );
}

export function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

export function hashOfStyle(asked: { move: TutorMove; style: AskStyle }, sources: Sources = repoSources()): string {
  const files = filesBehind(builderOf(asked, sources), sources);
  const texts = [...files].toSorted(([a], [b]) => (a < b ? -1 : 1)).map(([path, syntax]) => `${path}\n${syntax}`);
  return sha256([stableText(JSON.stringify(asked.style)), ...texts].join('\n'));
}

/** The content of app/lib/ai/tutor/ask-hashes.json. */
export function allAskHashes(sources: Sources = repoSources()): Record<string, string> {
  const classes = TUTOR_MOVES.flatMap((move) =>
    MODEL_CLASSES.map((cls) => [askHashKey({ move, cls }), hashOfStyle({ move, style: ASK_TABLE[move][cls] }, sources)] as const),
  );
  const families = MODEL_ROWS.flatMap(({ family, cls, asks = {} }) =>
    TUTOR_MOVES.flatMap((move) => {
      const own = asks[move];
      if (own === undefined) return [];
      return [[askHashKey({ move, cls }, family), hashOfStyle({ move, style: { ...ASK_TABLE[move][cls], ...own } }, sources)] as const];
    }),
  );
  return Object.fromEntries([...classes, ...families]);
}

export function itemsHashOf(json: string): string {
  return sha256(stableText(json));
}

export function itemsHash(feature: TestedFeature, target: Lang, dir = ITEMS_DIR): string {
  return itemsHashOf(readFileSync(itemFilePath(feature, target, dir), 'utf8'));
}

export interface Hashes {
  prompt(feature: TestedFeature): string;
  items(feature: TestedFeature, target: Lang): string;
}

/** The model on the device is of the smallest class, and that is how it is asked. */
const DEVICE_CLASS: ModelClass = 'small';

export const REPO_HASHES: Hashes = {
  prompt: (feature) => hashOfStyle({ move: MOVE_OF[feature], style: ASK_TABLE[MOVE_OF[feature]][DEVICE_CLASS] }),
  items: (feature, target) => itemsHash(feature, target),
};

/** Each hash once. For one pass over many lines, not for a server that lives while the files change. */
export function computedOnce(hashes: Hashes): Hashes {
  const known = new Map<string, string>();
  const once = (name: string, compute: () => string): string => {
    const hash = known.get(name) ?? compute();
    known.set(name, hash);
    return hash;
  };
  return {
    prompt: (feature) => once(feature, () => hashes.prompt(feature)),
    items: (feature, target) => once(`${feature} ${target}`, () => hashes.items(feature, target)),
  };
}

/** A line of a run says what it was made with. */
export interface Made {
  feature: TestedFeature;
  target: Lang;
  promptHash: string;
  itemsHash: string;
}

export function isCurrent(made: Made, hashes: Hashes): boolean {
  return made.promptHash === hashes.prompt(made.feature) && made.itemsHash === hashes.items(made.feature, made.target);
}
