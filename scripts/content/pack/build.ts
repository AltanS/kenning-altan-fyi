/**
 * The content packs: course-<lang>, lexicon and sentences-<lang>. Files are named by their hash, flat in
 * the packs folder, as scripts/packs/build.ts does for engines and models. Both builds share manifest.json,
 * and each keeps the entries of the other's kinds.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

import { LANGS, type Lang } from '#app/lib/lang';
import { PACKS_PATH, type PackEntry, type PackKind } from '#app/lib/packs/manifest';
import type { LexiconPack, SentencePack } from '#app/lib/dictionary/contracts';
import type { CoursePack, ErrorTag, TeacherNotesMap } from '#app/lib/tutor/types';
import { lexiconShortfalls, phraseShortfall, sentenceShortfall, unitShortfall, type Shortfall } from '../floors';
import { canonicalJson } from './canonical';
import type { Eligible } from './eligible';

/** Concepts that come after the others of the same word and band, in this order. The lookup keeps the order of the pack. */
export const LATER_SENSES: readonly string[] = [
  'good-day', 'good-afternoon', 'have-a-nice-day', 'you.formal', 'you.several', 'love', 'like', 'light.colour',
  'open.adj', 'stay.hotel', 'lie.position', 'fly.insect', 'miss.bus', 'letter.alphabet', 'ice', 'neighbourhood',
  'drink.verb', 'cool', 'depart', 'floor.storey', 'child', 'alone', 'hard-working', 'morning', 'evening', 'after',
  'departure', 'face', 'live.reside', 'have', 'dessert', 'bakery', 'cooker', 'daughter', 'much', 'clock', 'pupil',
];

const OWN_KINDS: ReadonlySet<PackKind> = new Set(['course', 'lexicon', 'sentences']);
const HASH_LENGTH = 8;
const OWN_LICENCE = { licence: 'MIT', attribution: 'Kenning course content' };
const BANK_LICENCE = { licence: 'CC BY 2.0 FR', attribution: 'Sentences from Tatoeba, tatoeba.org, each with its author. Some are CC0 1.0.' };

export interface PackFileOut {
  name: string;
  body: string;
  entry: PackEntry;
}

export interface Built {
  files: PackFileOut[];
  /** Why a pack is not there, one line each. */
  withheld: string[];
}

function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

type Meta = Pick<PackEntry, 'id' | 'kind' | 'lang' | 'requires' | 'licence' | 'attribution'>;

/** The version is the hash of the content without it, the file name the hash of the file. */
function packFile<Content extends CoursePack | LexiconPack | SentencePack>(meta: Meta, content: Omit<Content, 'version'>): PackFileOut {
  const version = sha256(canonicalJson(content)).slice(0, HASH_LENGTH);
  const body = canonicalJson({ ...content, version });
  const hash = sha256(body);
  const name = `${meta.id}.${hash.slice(0, HASH_LENGTH)}.json`;
  const files = [{ url: `${PACKS_PATH}${name}`, bytes: Buffer.byteLength(body), sha256: hash }];
  return { name, body, entry: { ...meta, version, files, resumable: false } };
}

function underFloor(id: string, shortfalls: readonly Shortfall[]): string | null {
  const short = shortfalls.filter((shortfall) => !shortfall.isMet);
  return short.length === 0 ? null : `${id}: under the floor, ${short.map((shortfall) => shortfall.text).join(', ')}`;
}

const byId = <Row extends { id: string }>(rows: readonly Row[]): Row[] => rows.toSorted((a, b) => (a.id < b.id ? -1 : 1));

function coursePack(lang: Lang, content: Eligible, tags: readonly ErrorTag[], teacherNotes?: TeacherNotesMap): PackFileOut {
  const units = content.units.filter((unit) => unit.lang === lang);
  const scenes = byId(content.scenes.filter((scene) => scene.lang === lang));
  const used = new Set(
    [...units.flatMap((unit) => unit.items), ...scenes.flatMap((scene) => scene.turns.map((turn) => turn.task))]
      .flatMap((item) => item.wrong.map((entry) => entry.tag)),
  );
  const notes = teacherNotes !== undefined && Object.keys(teacherNotes).length > 0 ? { teacherNotes } : null;
  return packFile<CoursePack>(
    // The form table of a miss comes from the word list.
    { id: `course-${lang}`, kind: 'course', lang, requires: ['lexicon'], ...OWN_LICENCE },
    { schema: 1, lang, units, scenes, tags: byId(tags.filter((tag) => used.has(tag.id))), ...notes },
  );
}

/** Builds in memory. A pack under its floor is not built, so an unfinished course never ships as finished. */
export function buildContentPacks(
  content: Eligible,
  tags: ReadonlyMap<Lang, readonly ErrorTag[]>,
  teacherNotes?: ReadonlyMap<Lang, TeacherNotesMap>,
): Built {
  const concepts = byId(content.concepts).toSorted((a, b) => LATER_SENSES.indexOf(a.id) - LATER_SENSES.indexOf(b.id));
  const lexicon = underFloor('lexicon', lexiconShortfalls(concepts));
  if (lexicon !== null) return { files: [], withheld: [lexicon, 'course and sentences: they need the lexicon pack'] };

  // The phrasebook has its own floor: under it the word list ships alone.
  const fewPhrases = underFloor('phrases', [phraseShortfall(content.phrases)]);
  const phrases = fewPhrases === null ? byId(content.phrases) : [];
  const files = [packFile<LexiconPack>({ id: 'lexicon', kind: 'lexicon', requires: [], ...OWN_LICENCE }, { schema: 1, concepts, phrases })];
  const withheld: string[] = fewPhrases === null ? [] : [fewPhrases];
  for (const lang of LANGS) {
    const course = underFloor(`course-${lang}`, [unitShortfall(content.units.filter((unit) => unit.lang === lang))]);
    if (course === null) files.push(coursePack(lang, content, tags.get(lang) ?? [], teacherNotes?.get(lang)));
    else withheld.push(course);

    const bank = underFloor(`sentences-${lang}`, [sentenceShortfall(concepts, content.sentences, lang)]);
    if (bank !== null) {
      withheld.push(bank);
      continue;
    }
    const sentences = byId(content.sentences.filter((row) => row.lang === lang));
    files.push(packFile<SentencePack>({ id: `sentences-${lang}`, kind: 'sentences', lang, requires: ['lexicon'], ...BANK_LICENCE }, { schema: 1, lang, sentences }));
  }
  return { files, withheld };
}

/** Only what this build must read of a manifest. The rest of a kept entry is passed through as it is. */
const manifestSchema = z.looseObject({
  manifestVersion: z.literal(1),
  generatedAt: z.string(),
  packs: z.array(z.looseObject({ id: z.string(), kind: z.enum(['engine', 'mt', 'lexicon', 'course', 'sentences', 'lm']) })),
});

/** Writes the pack files, then manifest.json in one step. Content packs that fell under the floor leave it. */
export function writeContentPacks(out: string, { files }: Built, now: Date): void {
  mkdirSync(out, { recursive: true });
  for (const { name, body } of files) writeFileSync(join(out, name), body);
  const path = join(out, 'manifest.json');
  const before = existsSync(path) ? manifestSchema.parse(JSON.parse(readFileSync(path, 'utf8'))) : null;
  const others = (before?.packs ?? []).filter((entry) => !OWN_KINDS.has(entry.kind));
  const packs = [...others, ...files.map((file) => file.entry)].toSorted((a, b) => a.id.localeCompare(b.id));
  // Nothing changed means the same bytes, also the date.
  const isSame = before !== null && canonicalJson(before.packs) === canonicalJson(packs);
  const generatedAt = isSame ? before.generatedAt : now.toISOString();
  const temporary = join(out, '.building-manifest.json');
  writeFileSync(temporary, `${JSON.stringify({ manifestVersion: 1, generatedAt, packs }, null, 1)}\n`);
  renameSync(temporary, path);
}
