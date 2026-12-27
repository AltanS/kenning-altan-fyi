/**
 * Read content files from a directory or from one file, with what a check needs around it:
 * the tags and the other units beside a unit, and the word list of the content tree.
 * A file that does not parse is a finding, never a skipped file.
 */
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { z } from 'zod';

import { isLang, LANGS, type Lang } from '#app/lib/lang';
import type { JsonValue } from '#app/lib/json';
import type { ErrorTag, Scene, TeacherNotesMap, Unit } from '#app/lib/tutor/types';
import type { Concept, Phrase, SentenceRow } from '#app/lib/dictionary/contracts';
import {
  conceptSchema, functionWordsSchema, namesSchema, phraseSchema, sceneSchema, sentenceSchema, tagFileSchema, teacherNotesSchema, unitSchema,
  type FunctionWords,
} from '../../content/schema';
import { decisionsSchema, recordSchema, type BlindRecord, type Decision } from './blind/record';
import type { Finding } from './report';

export interface Loaded<Value> {
  file: string;
  value: Value;
  /** The text as read, for the checks that look at every string. */
  json: JsonValue;
  /** false for context files: they are read so that others can be checked, and are not reported on. */
  isTarget: boolean;
}

export interface Corpus {
  units: Loaded<Unit>[];
  scenes: Loaded<Scene>[];
  concepts: Loaded<Concept[]>[];
  sentences: Loaded<SentenceRow[]>[];
  /** The phrasebook, content/phrases/<topic>.json. */
  phrases: Loaded<Phrase[]>[];
  tags: Map<Lang, ErrorTag[]>;
  teacherNotes: Map<Lang, TeacherNotesMap>;
  functionWords: FunctionWords;
  names: string[];
  /** The blind solve records and the authors' decisions, by unit or scene id. */
  records: Map<string, BlindRecord>;
  decisions: Map<string, Decision[]>;
  findings: Finding[];
}

export function loadCorpus(path: string): Corpus {
  const target = resolve(path);
  if (!existsSync(target)) throw new Error(`No such file or directory: ${path}`);
  const corpus: Corpus = {
    units: [], scenes: [], concepts: [], sentences: [], phrases: [], tags: new Map(), teacherNotes: new Map(), functionWords: {}, names: [], findings: [],
    records: new Map(), decisions: new Map(),
  };
  const isFile = statSync(target).isFile();
  const targets = isFile ? [target] : listContentFiles(target);
  if (targets.length === 0) throw new Error(`No content files under ${path}`);
  for (const file of targets) readOne(corpus, file, true);
  for (const file of contextFiles(target, isFile)) {
    if (!targets.includes(file)) readOne(corpus, file, false);
  }
  return corpus;
}

function listContentFiles(directory: string): string[] {
  return readdirSync(directory, { recursive: true, encoding: 'utf8' })
    // The test items of the on-device model are no content of the app, scripts/ai-gates reads and checks them.
    .filter((name) => /\.jsonl?$/u.test(name) && !name.startsWith(`ai-tests${sep}`))
    .map((name) => join(directory, name))
    .toSorted();
}

function contentRoot(path: string): string | null {
  const parts = path.split(sep);
  const index = parts.lastIndexOf('content');
  return index === -1 ? null : parts.slice(0, index + 1).join(sep);
}

/** Tags and sibling units for a single file, and the word list and course of the tree the path lies in. */
function contextFiles(target: string, isFile: boolean): string[] {
  const beside = isFile ? listContentFiles(dirname(target)) : [];
  const root = contentRoot(target);
  // The course too: a scene is checked against the words of the unit it follows.
  const trees = root === null ? [] : [join(root, 'lexicon'), join(root, 'course')].filter((tree) => existsSync(tree));
  return [...new Set([...beside, ...trees.flatMap(listContentFiles)])];
}

function readOne(corpus: Corpus, file: string, isTarget: boolean): void {
  const text = readFileSync(file, 'utf8');
  const name = basename(file);
  if (name.endsWith('.jsonl')) return readSentences(corpus, file, text, isTarget);
  const json = parseJson(corpus, file, text);
  if (json === null) return;
  if (name === 'tags.json') return readTags(corpus, file, json);
  if (name === 'function-words.json') return readInto(corpus, file, functionWordsSchema, json, (value) => Object.assign(corpus.functionWords, value));
  if (name === 'names.json') return readInto(corpus, file, namesSchema, json, (value) => corpus.names.push(...value));
  if (name.endsWith('.blind.json')) {
    return readInto(corpus, file, recordSchema, json, (value) => corpus.records.set(name.slice(0, -'.blind.json'.length), value));
  }
  if (name.endsWith('.decisions.json')) {
    return readInto(corpus, file, decisionsSchema, json, (value) => corpus.decisions.set(name.slice(0, -'.decisions.json'.length), value));
  }
  const loaded = { file, json, isTarget };
  // By folder, not by shape: a broken phrase must not be read as a broken concept.
  if (basename(dirname(file)) === 'teacher-notes') {
    const lang = name.replace(/\.json$/u, '');
    if (!isLang(lang)) return fail(corpus, file, '', `unknown teacher-notes language: ${lang}`);
    return readInto(corpus, file, teacherNotesSchema, json, (value) => corpus.teacherNotes.set(lang, value));
  }
  if (basename(dirname(file)) === 'phrases') {
    return readInto(corpus, file, z.array(phraseSchema), json, (value) => corpus.phrases.push({ ...loaded, value }));
  }
  if (Array.isArray(json)) return readInto(corpus, file, z.array(conceptSchema), json, (value) => corpus.concepts.push({ ...loaded, value }));
  if (z.looseObject({ turns: z.array(z.json()) }).safeParse(json).success) {
    return readInto(corpus, file, sceneSchema, json, (value) => corpus.scenes.push({ ...loaded, value }));
  }
  return readInto(corpus, file, unitSchema, json, (value) => corpus.units.push({ ...loaded, value }));
}

function fail(corpus: Corpus, file: string, id: string, message: string): void {
  corpus.findings.push({ check: 'schema', file, id, message });
}

function parseJson(corpus: Corpus, file: string, text: string): JsonValue | null {
  try {
    return z.json().parse(JSON.parse(text));
  } catch (error) {
    fail(corpus, file, '', `not JSON: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

function readInto<Value>(corpus: Corpus, file: string, schema: z.ZodType<Value>, json: JsonValue, keep: (value: Value) => void): void {
  const parsed = schema.safeParse(json);
  if (parsed.success) {
    keep(parsed.data);
    return;
  }
  for (const issue of parsed.error.issues) fail(corpus, file, issue.path.join('.'), issue.message);
}

function readTags(corpus: Corpus, file: string, json: JsonValue): void {
  readInto(corpus, file, tagFileSchema, json, (value) => {
    const lists: [Lang, ErrorTag[]][] = Array.isArray(value)
      ? groupByLang(value)
      : LANGS.flatMap((lang) => (value[lang] === undefined ? [] : [[lang, value[lang]]]));
    for (const [lang, tags] of lists) corpus.tags.set(lang, [...(corpus.tags.get(lang) ?? []), ...tags]);
  });
}

/** A tag id starts with its language: "tr.case.missing-dat". */
function groupByLang(tags: ErrorTag[]): [Lang, ErrorTag[]][] {
  return LANGS.map((lang) => [lang, tags.filter((tag) => tag.id.startsWith(`${lang}.`))]);
}

function readSentences(corpus: Corpus, file: string, text: string, isTarget: boolean): void {
  const rows: SentenceRow[] = [];
  for (const [index, line] of text.split('\n').entries()) {
    if (line.trim() === '') continue;
    const json = parseJson(corpus, file, line);
    if (json === null) continue;
    const parsed = sentenceSchema.safeParse(json);
    if (!parsed.success) {
      fail(corpus, file, `line ${index + 1}`, parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; '));
      continue;
    }
    rows.push(parsed.data);
  }
  corpus.sentences.push({ file, value: rows, json: null, isTarget });
}
