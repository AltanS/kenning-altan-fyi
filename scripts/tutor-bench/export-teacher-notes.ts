/**
 * Compiles checked teacher notes (JSONL from teacher-notes.ts / generate-all.ts) into content/teacher-notes/<lang>.json.
 * Every struck item is removed before writing.
 *
 *   node --import tsx scripts/tutor-bench/export-teacher-notes.ts <notes.jsonl> [out-dir]
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

import { createLexicon } from '#app/lib/dictionary/lexicon';
import { LANGS, type ExplainLang, type Lang } from '#app/lib/lang';
import type { TeacherNotesMap, Unit } from '#app/lib/tutor/types';
import { conceptSchema, teacherNotesSchema, unitSchema } from '../../content/schema';

const SECTIONS = ['use', 'mixups', 'mistakes', 'combinations', 'good'] as const;
const EXPLAIN_LANGS: readonly ExplainLang[] = ['en', 'de'];
const HEADS = {
  word: { use: 'Use', mixups: 'Mixed up with', mistakes: 'Typical mistakes', combinations: 'Fixed combinations', good: 'Good to know' },
  unit: { use: 'Why', mixups: 'Against the neighbour rule', mistakes: 'Typical mistakes', combinations: 'Exceptions', good: 'Good to know' },
} as const;

const sectionsSchema = z.object({
  use: z.array(z.string()).default([]),
  mixups: z.array(z.string()).default([]),
  mistakes: z.array(z.string()).default([]),
  combinations: z.array(z.string()).default([]),
  good: z.array(z.string()).default([]),
});
const versionsSchema = z.object({ en: sectionsSchema.optional(), de: sectionsSchema.optional() });
const strikeSchema = z.object({ lang: z.enum(['en', 'de']), section: z.enum(SECTIONS), index: z.number(), why: z.string() });
const checkedSchema = z.object({
  key: z.string(),
  writer: z.string(),
  versions: versionsSchema,
  claims: z.number(),
  struck: z.array(strikeSchema),
});
type Checked = z.infer<typeof checkedSchema>;

const CONTENT_ROOT = join(import.meta.dirname, '..', '..', 'content');
const jsonOf = (path: string) => z.json().parse(JSON.parse(readFileSync(join(CONTENT_ROOT, path), 'utf8')));
const concepts = readdirSync(join(CONTENT_ROOT, 'lexicon/concepts')).flatMap((name) => z.array(conceptSchema).parse(jsonOf('lexicon/concepts/' + name)));
const lexicon = createLexicon({ schema: 1, version: 'export', phrases: [], concepts });
const unitsByLang = new Map<Lang, Unit[]>(
  LANGS.map((lang) => [
    lang,
    readdirSync(join(CONTENT_ROOT, 'course', lang))
      .filter((name) => /\.a\d\.\d\d\.json$/u.test(name))
      .map((name) => unitSchema.parse(jsonOf('course/' + lang + '/' + name))),
  ]),
);

interface ParsedKey {
  kind: 'word' | 'unit';
  lang: Lang;
  mapKey: string;
  name: string;
}

interface TeacherNoteEntry {
  en?: string;
  de?: string;
}

function parseKey(key: string): ParsedKey {
  const [kind, first = '', second = ''] = key.split(' ');
  if (kind === 'unit') {
    const lang = z.enum(LANGS).parse(first.split('.')[0]);
    const title = unitsByLang.get(lang)?.find(({ id }) => id === first)?.title.en ?? first;
    return { kind: 'unit', lang, mapKey: 'unit:' + first, name: 'the rule "' + title + '"' };
  }
  const lang = z.enum(LANGS).parse(first);
  const lemma = lexicon.concept(second)?.words[lang].lemma ?? second;
  return { kind: 'word', lang, mapKey: 'word:' + second, name: '"' + lemma + '"' };
}

function renderVersion(note: Checked, parsed: ReturnType<typeof parseKey>, explainLang: ExplainLang): string | null {
  const version = note.versions[explainLang];
  if (version === undefined) return null;
  const isStruck = (section: (typeof SECTIONS)[number], index: number): boolean =>
    note.struck.some((entry) => entry.lang === explainLang && entry.section === section && entry.index === index);
  const lines = SECTIONS.flatMap((section) => {
    const kept = version[section].filter((_, index) => !isStruck(section, index)).map((item) => item.trim()).filter(Boolean);
    return kept.length === 0 ? [] : [HEADS[parsed.kind][section] + ': ' + kept.join(' ')];
  });
  return lines.length === 0 ? null : ["Teacher's note on " + parsed.name + ':', ...lines].join('\n');
}

function main(): void {
  const [inputPath, outDir = join(CONTENT_ROOT, 'teacher-notes')] = process.argv.slice(2);
  if (inputPath === undefined) throw new Error('Usage: export-teacher-notes.ts <notes.jsonl> [out-dir]');
  const rows = readFileSync(inputPath, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => checkedSchema.parse(JSON.parse(line)));
  const byKey = new Map<string, Checked>();
  for (const row of rows) byKey.set(row.key, row);

  const byLang = new Map<Lang, Record<string, TeacherNoteEntry>>(LANGS.map((lang) => [lang, {}]));
  let totalClaims = 0;
  let totalStruck = 0;

  for (const note of byKey.values()) {
    totalClaims += note.claims;
    totalStruck += note.struck.length;
    const parsed = parseKey(note.key);
    const entry: TeacherNoteEntry = {};
    for (const explainLang of EXPLAIN_LANGS) {
      const text = renderVersion(note, parsed, explainLang);
      if (text !== null) entry[explainLang] = text;
    }
    if (entry.en !== undefined || entry.de !== undefined) {
      const target = byLang.get(parsed.lang);
      if (target !== undefined) target[parsed.mapKey] = entry;
    }
  }

  mkdirSync(outDir, { recursive: true });
  for (const lang of LANGS) {
    const raw = byLang.get(lang) ?? {};
    const sorted: TeacherNotesMap = Object.fromEntries(
      Object.entries(raw).toSorted(([a], [b]) => a.localeCompare(b)),
    );
    const validated = teacherNotesSchema.parse(sorted);
    const json = JSON.stringify(validated, null, 2) + '\n';
    writeFileSync(join(outDir, lang + '.json'), json);
    console.log(lang + ': ' + Object.keys(validated).length + ' notes, ' + Math.round(Buffer.byteLength(json) / 1024) + ' KB');
  }
  console.log('total unique notes: ' + byKey.size + ', claims: ' + totalClaims + ', struck removed: ' + totalStruck);
}

main();
