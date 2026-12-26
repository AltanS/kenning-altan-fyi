/**
 * What a gate entry is tied to: the code that makes the prompt and checks the answer, and the test items.
 * The code is hashed as its syntax tree, so a comment or the formatter closes no gate.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseSync } from 'vite';
import { z } from 'zod';

import type { GateEntry, GateFile, ModelFeature } from '#app/lib/ai/contracts';
import type { Lang } from '#app/lib/lang';
import { ITEMS_DIR, itemFilePath } from './items';

export const REPO_DIR = join(import.meta.dirname, '../..');
const FEATURES_DIR = 'app/lib/ai/features';
const GUARDS_FILE = 'app/lib/ai/lm/guards.ts';
/** The same model gives other texts with another context size, another cache or another version of its library. */
const SETUP_FILES = ['app/lib/ai/lm/litert.worker.ts', 'app/lib/ai/lm/wllama.worker.ts', 'app/lib/ai/lm/protocol.ts'];
const PACKAGE_FILE = 'package.json';
/** A talk also cuts lines into sentences and reads them with the phrase matcher of the exercises. */
const TALK_FILES = [
  'app/lib/ai/translate/segment.ts',
  'app/lib/tutor/check/normalise.ts',
  'app/lib/tutor/check/phrase.ts',
];

const LIBRARIES = ['@litert-lm/core', '@wllama/wllama'];
const versions = z.record(z.string(), z.string()).default({});
const packageFile = z.object({ dependencies: versions, devDependencies: versions });

function libraryVersions(sources: Sources): string[] {
  const { dependencies, devDependencies } = packageFile.parse(JSON.parse(sources.read(PACKAGE_FILE)));
  const all = new Map(Object.entries({ ...devDependencies, ...dependencies }));
  return LIBRARIES.map((name) => {
    const version = all.get(name);
    if (version === undefined) throw new Error(`${PACKAGE_FILE} has no ${name}.`);
    return `${name}@${version}`;
  });
}

/** Paths are relative to the repository, so a test can hand in changed sources. */
export interface Sources {
  read(path: string): string;
  /** The files directly in a folder, empty when there is no folder. */
  list(folder: string): string[];
}

export function repoSources(root = REPO_DIR): Sources {
  return {
    read: (path) => readFileSync(join(root, path), 'utf8'),
    list: (folder) => (existsSync(join(root, folder)) ? readdirSync(join(root, folder)) : []),
  };
}

function promptFiles(feature: ModelFeature, sources: Sources): string[] {
  const folder = `${FEATURES_DIR}/${feature}`;
  const parts = sources.list(folder).map((name) => `${folder}/${name}`);
  const shared = [GUARDS_FILE, ...SETUP_FILES, ...(feature === 'talk' ? TALK_FILES : [])];
  return [`${folder}.ts`, ...parts.filter((path) => path.endsWith('.ts')).toSorted(), ...shared];
}

/** Where a node stands and how a value was typed say nothing about what the code does. */
const LAYOUT_KEYS = new Set(['start', 'end', 'loc', 'range', 'raw', 'comments']);

/** Types are gone before the code runs. */
const typeOnly = z.union([
  z.looseObject({ type: z.enum(['TSInterfaceDeclaration', 'TSTypeAliasDeclaration']) }),
  z.looseObject({ importKind: z.literal('type') }),
  z.looseObject({ exportKind: z.literal('type') }),
]);

function syntaxOf(path: string, code: string): string {
  const { program, errors } = parseSync(path, code, { preserveParens: false });
  if (errors.length > 0) throw new Error(`${path} does not parse: ${errors[0]?.message}`);
  return JSON.stringify(program, (key, value) => {
    if (LAYOUT_KEYS.has(key)) return undefined;
    if (Array.isArray(value)) return value.filter((node) => !typeOnly.safeParse(node).success);
    // JSON has no bigint.
    return Object(value) instanceof BigInt ? `${value}n` : value;
  });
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

function sha256(text: string): string {
  return `sha256:${createHash('sha256').update(text).digest('hex')}`;
}

export function promptHash(feature: ModelFeature, sources: Sources = repoSources()): string {
  const parts = promptFiles(feature, sources).map(
    (path) => `${path}\n${stableText(syntaxOf(path, sources.read(path)))}`,
  );
  return sha256([...parts, ...libraryVersions(sources)].join('\n'));
}

export function itemsHashOf(json: string): string {
  return sha256(stableText(json));
}

export function itemsHash(feature: ModelFeature, target: Lang, dir = ITEMS_DIR): string {
  return itemsHashOf(readFileSync(itemFilePath(feature, target, dir), 'utf8'));
}

export interface Hashes {
  prompt(feature: ModelFeature): string;
  items(feature: ModelFeature, target: Lang): string;
}

export const REPO_HASHES: Hashes = {
  prompt: (feature) => promptHash(feature),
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

/** A gate entry, or a line of a run: both say what they were made with. */
export type Made = Pick<GateEntry, 'feature' | 'target' | 'promptHash' | 'itemsHash'>;

export function isCurrent(entry: Made, hashes: Hashes): boolean {
  return (
    entry.promptHash === hashes.prompt(entry.feature) && entry.itemsHash === hashes.items(entry.feature, entry.target)
  );
}

/** The gate file without the entries whose prompt or items changed since their run. */
export function dropStale(file: GateFile, hashes: Hashes): GateFile {
  return { ...file, entries: file.entries.filter((entry) => isCurrent(entry, hashes)) };
}
