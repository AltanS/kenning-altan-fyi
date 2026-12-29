/**
 * Server-side reader and hot-reloading cache for Kenning content packs on disk.
 *
 * `scripts/packs/push.ts` atomically replaces `manifest.json` while Node keeps
 * running. Every lookup checks `stat(manifest.json)` first (`mtimeMs`, `size`,
 * `ino`) and drops only the cached packs whose url or version changed.
 */
import { readFile, realpath, stat } from 'node:fs/promises';
import { basename, isAbsolute, join, relative, resolve } from 'node:path';
import { z } from 'zod';

import { buildLanguageContent, type LanguageContent } from '#app/components/practice/content/language-content';
import type { LexiconPack, SentencePack, SentenceRow } from '#app/lib/dictionary/contracts';
import { createLexicon, type Lexicon } from '#app/lib/dictionary/lexicon';
import { jsonValueSchema, type JsonValue } from '#app/lib/json';
import { LANGS, type Lang } from '#app/lib/lang';
import { PACKS_PATH, type PackEntry, type PackManifest } from '#app/lib/packs/manifest';
import { parseManifest } from '#app/lib/packs/manifest-schema';
import { createReach, type IsWithinReach } from '#app/lib/page/within-reach';
import type { BankSentence } from '#app/lib/tutor/today/ports';
import type { CoursePack } from '#app/lib/tutor/types';
import { CONFIG } from '#config';
import { conceptSchema, phraseSchema, sceneSchema, tagSchema, teacherNotesSchema, unitSchema } from '../../../content/schema';

const langSchema = z.enum(LANGS);
const absentErrorSchema = z.object({ code: z.enum(['ENOENT', 'ENOTDIR']) });

const lexiconPackSchema = z.object({
  schema: z.literal(1),
  version: z.string(),
  concepts: z.array(jsonValueSchema),
  phrases: z.array(jsonValueSchema).default([]),
});
const looseConceptSchema = conceptSchema.strip();
const loosePhraseSchema = phraseSchema.strip();

const coursePackSchema = z.object({
  schema: z.literal(1),
  lang: langSchema,
  version: z.string(),
  units: z.array(unitSchema),
  tags: z.array(tagSchema),
  scenes: z.array(sceneSchema),
  teacherNotes: teacherNotesSchema.optional(),
}) satisfies z.ZodType<CoursePack>;

const sentencePairSchema = z.object({
  lang: langSchema,
  id: z.string(),
  text: z.string(),
  author: z.string(),
  licence: z.string(),
});

const sentenceRowSchema = z.object({
  id: z.string(),
  lang: langSchema,
  text: z.string(),
  author: z.string(),
  licence: z.string(),
  concepts: z.array(z.string()),
  pairs: z.array(sentencePairSchema),
}) satisfies z.ZodType<SentenceRow>;

const sentencePackSchema = z.object({
  schema: z.literal(1),
  lang: langSchema,
  version: z.string(),
  sentences: z.array(sentenceRowSchema),
}) satisfies z.ZodType<SentencePack>;

export interface LoadedLexicon {
  pack: LexiconPack;
  lexicon: Lexicon;
}

export interface BankSentencesOptions {
  /** Filter sentences using the same `within-reach` rule used by `app/lib/page/learning.ts`. */
  withinReach?: boolean;
}

export interface ServerPackRegistry {
  getCoursePack(lang: Lang): Promise<CoursePack | null>;
  getLexicon(): Promise<LoadedLexicon | null>;
  getSentencePack(lang: Lang): Promise<SentencePack | null>;
  getLanguageContent(lang: Lang): Promise<LanguageContent | null>;
  getBankSentences(lang: Lang, lemma: string, options?: BankSentencesOptions): Promise<BankSentence[]>;
  listAvailableLanguages(): Promise<Lang[]>;
}

interface ManifestStamp {
  mtimeMs: number;
  size: number;
  ino: number;
}

interface CachedEntry<T> {
  key: string;
  promise: Promise<T | null>;
}

/**
 * Resolves a manifest `url` strictly inside `packsDir`.
 * Returns `null` for any missing `/packs/` prefix, percent-encoded traversal,
 * backslash, NUL byte, empty segment, or path escaping `packsDir`.
 */
export function resolvePackFilePath(packsDir: string, url: string): string | null {
  if (!url.startsWith(PACKS_PATH)) return null;
  const rawRelative = url.slice(PACKS_PATH.length);
  if (rawRelative === '' || rawRelative.includes('\u0000') || rawRelative.includes('\\')) return null;

  let decoded: string;
  try {
    decoded = decodeURIComponent(rawRelative);
  } catch {
    return null;
  }
  if (decoded === '' || decoded.includes('\u0000') || decoded.includes('\\')) return null;
  if (decoded.startsWith('/') || decoded.endsWith('/')) return null;

  const segments = decoded.split('/');
  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) return null;

  const rootDir = resolve(packsDir);
  const candidate = resolve(rootDir, decoded);
  const name = basename(candidate);
  if (name === '' || name === '.' || name === '..') return null;

  const rel = relative(rootDir, candidate);
  if (rel === '' || rel.startsWith('..') || isAbsolute(rel)) return null;
  return candidate;
}

async function absentAsNull<T>(operation: Promise<T>): Promise<T | null> {
  try {
    return await operation;
  } catch (cause) {
    if (absentErrorSchema.safeParse(cause).success) return null;
    throw cause;
  }
}

function parseJsonValue(text: string): JsonValue | null {
  try {
    const parsed = jsonValueSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

async function readPackJson(rootDir: string, url: string): Promise<JsonValue | null> {
  const candidate = resolvePackFilePath(rootDir, url);
  if (candidate === null) return null;

  // Verify real paths so symlinks inside `packsDir` cannot escape to outside files.
  const [realRoot, realTarget] = await Promise.all([
    absentAsNull(realpath(rootDir)),
    absentAsNull(realpath(candidate)),
  ]);
  if (realRoot === null || realTarget === null) return null;
  const rel = relative(realRoot, realTarget);
  if (rel === '' || rel.startsWith('..') || isAbsolute(rel)) return null;

  const text = await absentAsNull(readFile(realTarget, 'utf8'));
  return text === null ? null : parseJsonValue(text);
}

function parseLexiconPack(file: JsonValue): LexiconPack | null {
  const parsed = lexiconPackSchema.safeParse(file);
  if (!parsed.success) return null;
  const { schema, version, concepts, phrases } = parsed.data;
  return {
    schema,
    version,
    concepts: concepts.flatMap((raw) => {
      const concept = looseConceptSchema.safeParse(raw);
      return concept.success ? [concept.data] : [];
    }),
    phrases: phrases.flatMap((raw) => {
      const phrase = loosePhraseSchema.safeParse(raw);
      return phrase.success ? [phrase.data] : [];
    }),
  };
}

function parseCoursePack(file: JsonValue, expectedLang: Lang): CoursePack | null {
  const parsed = coursePackSchema.safeParse(file);
  if (!parsed.success || parsed.data.lang !== expectedLang) return null;
  return parsed.data;
}

function parseSentencePack(file: JsonValue, expectedLang: Lang): SentencePack | null {
  const parsed = sentencePackSchema.safeParse(file);
  if (!parsed.success || parsed.data.lang !== expectedLang) return null;
  return parsed.data;
}

function toBankSentence({ id, text, author, pairs }: SentenceRow): BankSentence {
  const gloss: BankSentence['gloss'] = {};
  const credit: BankSentence['credit'] = { target: { id, author }, gloss: {} };
  for (const pair of pairs) {
    if (gloss[pair.lang] !== undefined) continue;
    gloss[pair.lang] = pair.text;
    credit.gloss[pair.lang] = { id: pair.id, author: pair.author };
  }
  return { id, target: text, gloss, credit };
}

function entrySignature(entry: PackEntry | null): string | null {
  if (entry === null) return null;
  const url = entry.files[0]?.url ?? '';
  if (url === '') return null;
  return `${entry.version}\u0000${url}`;
}

function findLexiconEntry(manifest: PackManifest): PackEntry | null {
  return manifest.packs.find((entry) => entry.kind === 'lexicon') ?? null;
}

function findLangEntry(manifest: PackManifest, kind: 'course' | 'sentences', lang: Lang): PackEntry | null {
  return (
    manifest.packs.find((entry) => entry.kind === kind && (entry.lang === lang || entry.id === `${kind}-${lang}`)) ??
    null
  );
}

function languageContentSignature(parts: {
  lang: Lang;
  courseKey: string | null;
  lexiconKey: string | null;
  sentencesKey: string | null;
}): string {
  return `${parts.lang}\u0001${parts.courseKey ?? ''}\u0001${parts.lexiconKey ?? ''}\u0001${parts.sentencesKey ?? ''}`;
}

export function createServerPackRegistry(packsDir: string = CONFIG.packs.dir): ServerPackRegistry {
  const rootDir = resolve(packsDir);
  const manifestPath = join(rootDir, 'manifest.json');

  let manifestStamp: ManifestStamp | null = null;
  let manifest: PackManifest | null = null;

  let lexiconCache: CachedEntry<LoadedLexicon> | null = null;
  const courseCache = new Map<Lang, CachedEntry<CoursePack>>();
  const sentencesCache = new Map<Lang, CachedEntry<SentencePack>>();
  const languageContentCache = new Map<Lang, CachedEntry<LanguageContent>>();
  const reachCache = new Map<Lang, { key: string; matcher: IsWithinReach }>();

  function clearAllCaches(): void {
    lexiconCache = null;
    courseCache.clear();
    sentencesCache.clear();
    languageContentCache.clear();
    reachCache.clear();
  }

  function evictChangedEntries(nextManifest: PackManifest): void {
    const nextLexKey = entrySignature(findLexiconEntry(nextManifest));
    if (lexiconCache !== null && lexiconCache.key !== nextLexKey) {
      lexiconCache = null;
      reachCache.clear();
    }
    for (const lang of LANGS) {
      const nextCourseKey = entrySignature(findLangEntry(nextManifest, 'course', lang));
      if (courseCache.get(lang)?.key !== nextCourseKey) courseCache.delete(lang);

      const nextSentencesKey = entrySignature(findLangEntry(nextManifest, 'sentences', lang));
      if (sentencesCache.get(lang)?.key !== nextSentencesKey) sentencesCache.delete(lang);

      const nextContentKey = languageContentSignature({
        lang,
        courseKey: nextCourseKey,
        lexiconKey: nextLexKey,
        sentencesKey: nextSentencesKey,
      });
      if (languageContentCache.get(lang)?.key !== nextContentKey) languageContentCache.delete(lang);
    }
  }

  async function refreshManifest(): Promise<PackManifest | null> {
    const stats = await absentAsNull(stat(manifestPath));
    if (stats === null || !stats.isFile()) {
      if (manifest !== null || manifestStamp !== null) {
        manifest = null;
        manifestStamp = null;
        clearAllCaches();
      }
      return null;
    }

    const sameStamp =
      manifestStamp !== null &&
      manifestStamp.mtimeMs === stats.mtimeMs &&
      manifestStamp.size === stats.size &&
      manifestStamp.ino === stats.ino;
    if (sameStamp) return manifest;

    const text = await absentAsNull(readFile(manifestPath, 'utf8'));
    if (text === null) {
      manifest = null;
      manifestStamp = null;
      clearAllCaches();
      return null;
    }

    const nextStamp: ManifestStamp = { mtimeMs: stats.mtimeMs, size: stats.size, ino: stats.ino };
    const parsed = parseManifest(text);
    manifestStamp = nextStamp;
    if (parsed === null) {
      manifest = null;
      clearAllCaches();
      return null;
    }

    manifest = parsed;
    evictChangedEntries(parsed);
    return parsed;
  }

  async function getLexicon(): Promise<LoadedLexicon | null> {
    const current = await refreshManifest();
    if (current === null) return null;

    const entry = findLexiconEntry(current);
    const key = entrySignature(entry);
    const url = entry?.files[0]?.url;
    if (key === null || url === undefined) return null;

    if (lexiconCache !== null && lexiconCache.key === key) return lexiconCache.promise;

    const promise = (async (): Promise<LoadedLexicon | null> => {
      const json = await readPackJson(rootDir, url);
      if (json === null) return null;
      const pack = parseLexiconPack(json);
      if (pack === null) return null;
      return { pack, lexicon: createLexicon(pack) };
    })();

    const cached: CachedEntry<LoadedLexicon> = { key, promise };
    lexiconCache = cached;
    const loaded = await promise;
    if (loaded === null && lexiconCache === cached) lexiconCache = null;
    return loaded;
  }

  async function getCoursePack(lang: Lang): Promise<CoursePack | null> {
    const current = await refreshManifest();
    if (current === null) return null;

    const entry = findLangEntry(current, 'course', lang);
    const key = entrySignature(entry);
    const url = entry?.files[0]?.url;
    if (key === null || url === undefined) return null;

    const existing = courseCache.get(lang);
    if (existing !== undefined && existing.key === key) return existing.promise;

    const promise = (async (): Promise<CoursePack | null> => {
      const json = await readPackJson(rootDir, url);
      return json === null ? null : parseCoursePack(json, lang);
    })();

    const cached: CachedEntry<CoursePack> = { key, promise };
    courseCache.set(lang, cached);
    const loaded = await promise;
    if (loaded === null && courseCache.get(lang) === cached) courseCache.delete(lang);
    return loaded;
  }

  async function getSentencePack(lang: Lang): Promise<SentencePack | null> {
    const current = await refreshManifest();
    if (current === null) return null;

    const entry = findLangEntry(current, 'sentences', lang);
    const key = entrySignature(entry);
    const url = entry?.files[0]?.url;
    if (key === null || url === undefined) return null;

    const existing = sentencesCache.get(lang);
    if (existing !== undefined && existing.key === key) return existing.promise;

    const promise = (async (): Promise<SentencePack | null> => {
      const json = await readPackJson(rootDir, url);
      return json === null ? null : parseSentencePack(json, lang);
    })();

    const cached: CachedEntry<SentencePack> = { key, promise };
    sentencesCache.set(lang, cached);
    const loaded = await promise;
    if (loaded === null && sentencesCache.get(lang) === cached) sentencesCache.delete(lang);
    return loaded;
  }

  async function getBankSentences(
    lang: Lang,
    lemma: string,
    options: BankSentencesOptions = {},
  ): Promise<BankSentence[]> {
    const [loadedLexicon, sentencePack] = await Promise.all([getLexicon(), getSentencePack(lang)]);
    if (loadedLexicon === null || sentencePack === null) return [];

    const matchingConceptIds = new Set(
      loadedLexicon.pack.concepts
        .filter((concept) => concept.words[lang].lemma === lemma)
        .map((concept) => concept.id),
    );
    if (matchingConceptIds.size === 0) return [];

    const mapped = sentencePack.sentences
      .filter((sentence) => sentence.concepts.some((conceptId) => matchingConceptIds.has(conceptId)))
      .map(toBankSentence);

    if (options.withinReach !== true) return mapped;

    const lexKey = lexiconCache?.key ?? loadedLexicon.pack.version;
    const cachedReach = reachCache.get(lang);
    const matcher =
      cachedReach !== undefined && cachedReach.key === lexKey
        ? cachedReach.matcher
        : createReach(loadedLexicon.pack.concepts, lang);
    if (cachedReach === undefined || cachedReach.key !== lexKey) {
      reachCache.set(lang, { key: lexKey, matcher });
    }
    return mapped.filter((sentence) => matcher(lemma, sentence));
  }

  async function getLanguageContent(lang: Lang): Promise<LanguageContent | null> {
    const current = await refreshManifest();
    if (current === null) return null;

    const courseKey = entrySignature(findLangEntry(current, 'course', lang));
    const lexiconKey = entrySignature(findLexiconEntry(current));
    const sentencesKey = entrySignature(findLangEntry(current, 'sentences', lang));
    if (courseKey === null && lexiconKey === null) return null;

    const key = languageContentSignature({ lang, courseKey, lexiconKey, sentencesKey });
    const existing = languageContentCache.get(lang);
    if (existing !== undefined && existing.key === key) return existing.promise;

    const promise = (async (): Promise<LanguageContent | null> => {
      const [coursePack, loadedLexicon] = await Promise.all([getCoursePack(lang), getLexicon()]);
      if (coursePack === null && loadedLexicon === null) return null;
      return buildLanguageContent({
        lang,
        course: coursePack !== null ? { state: 'ready', pack: coursePack } : { state: 'none' },
        concepts: loadedLexicon?.pack.concepts ?? [],
        sentencesWith: (lemma) => getBankSentences(lang, lemma),
      });
    })();

    const cached: CachedEntry<LanguageContent> = { key, promise };
    languageContentCache.set(lang, cached);
    const loaded = await promise;
    if (loaded === null && languageContentCache.get(lang) === cached) languageContentCache.delete(lang);
    return loaded;
  }

  async function listAvailableLanguages(): Promise<Lang[]> {
    const current = await refreshManifest();
    if (current === null) return [];
    return LANGS.filter((lang) => findLangEntry(current, 'course', lang) !== null);
  }

  return {
    getCoursePack,
    getLexicon,
    getSentencePack,
    getLanguageContent,
    getBankSentences,
    listAvailableLanguages,
  };
}

let defaultPacks: ServerPackRegistry | null = null;

export function getServerPacks(): ServerPackRegistry {
  defaultPacks ??= createServerPackRegistry(CONFIG.packs.dir);
  return defaultPacks;
}
