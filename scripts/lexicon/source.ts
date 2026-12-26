/**
 * Reads what the authors write: content/lexicon/inventory.tsv (all concepts) and
 * content/lexicon/entries/<topic>.<band>.txt (everything else about a word). The format is in content/lexicon/AUTHORING.md.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import type { Concept, TopicId, Word } from '#app/lib/dictionary/contracts';
import { LANGS, type Lang } from '#app/lib/lang';
import type { KnownWords } from './vocabulary.ts';

export const LEXICON_DIR = join(import.meta.dirname, '..', '..', 'content', 'lexicon');

export const TOPICS = [
  'first-words',
  'people',
  'home',
  'food',
  'shopping',
  'town',
  'time',
  'work',
  'body',
  'free-time',
  'nature',
  'qualities',
] as const satisfies readonly TopicId[];

const BANDS = { '1': 1, '2': 2, '3': 3 } as const;
const hintText = z.string().trim();
const lemmaText = z.string().min(1);

const inventoryRow = z.object({
  id: z.string().regex(/^[a-z]+(?:-[a-z]+)*(?:\.[a-z]+)?$/u),
  topic: z.enum(TOPICS),
  band: z.enum(['1', '2', '3']).transform((band) => BANDS[band]),
  pos: z.enum(['noun', 'verb', 'adj', 'adv', 'phrase', 'function']),
  en: lemmaText,
  de: lemmaText,
  es: lemmaText,
  tr: lemmaText,
  'hint.en': hintText,
  'hint.de': hintText,
  'hint.es': hintText,
  'hint.tr': hintText,
});

export type InventoryRow = z.infer<typeof inventoryRow>;

export function parseInventory(text: string): InventoryRow[] {
  const [head = '', ...lines] = text.replace(/\n$/u, '').split('\n');
  const columns = head.split('\t');
  return lines.map((line, index) => {
    const cells = line.split('\t');
    if (cells.length !== columns.length) throw new Error('inventory.tsv line ' + (index + 2) + ': ' + cells.length + ' cells, not ' + columns.length);
    return inventoryRow.parse(Object.fromEntries(columns.map((column, at) => [column, cells[at]])));
  });
}

export function hintOf(row: InventoryRow): Record<Lang, string> | undefined {
  const hint = { en: row['hint.en'], de: row['hint.de'], es: row['hint.es'], tr: row['hint.tr'] };
  const filled = LANGS.filter((lang) => hint[lang] !== '');
  if (filled.length === 0) return undefined;
  if (filled.length < LANGS.length) throw new Error(row.id + ': a hint needs all four languages');
  return hint;
}

export interface Lemma {
  lemma: string;
  article?: string;
  gender?: 'm' | 'f' | 'n';
  isPluralOnly: boolean;
}

const GENDER = new Map(Object.entries<Word['gender']>({ der: 'm', die: 'f', das: 'n', el: 'm', la: 'f', los: 'm', las: 'f' }));

/**
 * "der Tisch", "el agua(f)", "die Eltern(pl)", "el/la dentista". A noun for both sexes with one form
 * has an article to show but no gender to ask for, so "la dentista" is right too.
 */
export function parseLemma(cell: string, lang: Lang, isNoun: boolean): Lemma {
  const isPluralOnly = cell.endsWith('(pl)');
  const text = cell.replace(/\((?:pl|f)\)$/u, '');
  const match = isNoun && (lang === 'de' || lang === 'es') ? /^(der\/die|el\/la|der|die|das|el|la|los|las) (.+)$/u.exec(text) : null;
  if (match === null) return { lemma: text, isPluralOnly };
  const [, article = '', lemma = ''] = match;
  const [spoken = ''] = article.split('/');
  if (article.includes('/') || (lang === 'de' && isPluralOnly)) return { lemma, article: spoken, isPluralOnly };
  return { lemma, article: spoken, gender: cell.endsWith('(f)') ? 'f' : GENDER.get(article), isPluralOnly };
}

/** One line of an entry: "de: pl Schlüssel; near Code". */
export interface WordNotes {
  also: string[];
  near: string[];
  var: string[];
  /** "as verb": a verb in this language, in a concept that is no verb in all four (can, must, be called). */
  isVerb: boolean;
  /** Slot id to a form written by hand. "-" takes a slot away. */
  slots: Record<string, string>;
}

type FourTexts = Concept['example'];

export interface Entry {
  id: string;
  file: string;
  notes: Record<Lang, WordNotes>;
  /** "tr note: ...": what a learner of this one language should know, for readers of all four. */
  langNotes: NonNullable<Concept['notes']>;
  /** Four sentences, with the word between stars. */
  example: FourTexts;
}

function parseNotes(line: string): WordNotes {
  const notes: WordNotes = { also: [], near: [], var: [], isVerb: false, slots: {} };
  for (const part of line.split(';').map((piece) => piece.trim())) {
    const at = part.indexOf(' ');
    const key = at === -1 ? part : part.slice(0, at);
    const value = at === -1 ? '' : part.slice(at + 1).trim();
    if (key === '') continue;
    if (value === '') throw new Error('Nothing after "' + key + '" in: ' + line);
    if (key === 'as') {
      if (value !== 'verb') throw new Error('Only "as verb" is known, not: ' + part);
      notes.isVerb = true;
      continue;
    }
    if (key === 'also' || key === 'near' || key === 'var') notes[key].push(...value.split(',').map((word) => word.trim()));
    else notes.slots[key] = value;
  }
  return notes;
}

/** "en | de | es | tr", or null when one is missing or there are more. */
function fourTexts(line: string): FourTexts | null {
  const [en = '', de = '', es = '', tr = '', ...rest] = line.split('|').map((part) => part.trim());
  return [en, de, es, tr].includes('') || rest.length > 0 ? null : { en, de, es, tr };
}

function parseExample(line: string, id: string): FourTexts {
  const texts = fourTexts(line);
  if (texts === null) throw new Error(id + ': an example has four sentences, en | de | es | tr');
  return texts;
}

const noteLine = (lang: Lang): string => lang + ' note';

function parseLangNotes(fields: ReadonlyMap<string, string>, id: string): Entry['langNotes'] {
  const notes: Entry['langNotes'] = {};
  for (const lang of LANGS) {
    const line = fields.get(noteLine(lang));
    if (line === undefined) continue;
    const texts = fourTexts(line);
    if (texts === null) throw new Error(id + ': a note has four texts, en | de | es | tr');
    notes[lang] = texts;
  }
  return notes;
}

const FIELDS: ReadonlySet<string> = new Set(['ex', ...LANGS, ...LANGS.map(noteLine)]);

/** Blocks start with "[id]". Every other line is "ex:", a language ("tr:") or its note ("tr note:"). A line with # is a comment. */
export function parseEntries(text: string, file: string): Entry[] {
  const blocks = text.replace(/^#.*$/gmu, '').split(/^(?=\[)/mu).filter((block) => block.trim() !== '');
  return blocks.map((block) => {
    const [head = '', ...lines] = block.trim().split('\n').map((line) => line.trim()).filter((line) => line !== '');
    const id = /^\[(.+)\]$/u.exec(head)?.[1];
    if (id === undefined) throw new Error(file + ': expected [id], got: ' + head);
    const fields = new Map(lines.map((line) => [line.slice(0, line.indexOf(':')), line.slice(line.indexOf(':') + 1).trim()]));
    const unknown = [...fields.keys()].find((key) => !FIELDS.has(key));
    if (unknown !== undefined || fields.size !== lines.length) throw new Error(file + ' [' + id + ']: a line is unknown or double');
    return {
      id,
      file,
      notes: { en: parseNotes(fields.get('en') ?? ''), de: parseNotes(fields.get('de') ?? ''), es: parseNotes(fields.get('es') ?? ''), tr: parseNotes(fields.get('tr') ?? '') },
      langNotes: parseLangNotes(fields, id),
      example: parseExample(fields.get('ex') ?? '', id),
    };
  });
}

export function readInventory(): InventoryRow[] {
  return parseInventory(readFileSync(join(LEXICON_DIR, 'inventory.tsv'), 'utf8'));
}

const wordList = z.array(z.string().min(1));
const functionWordsFile = z.strictObject({ en: wordList, de: wordList, es: wordList, tr: wordList });

/** Words that need no concept: articles, pronouns in their cases, forms of to be, and the names of people and places. */
export function readKnownWords(): KnownWords {
  const read = (name: string): string => readFileSync(join(LEXICON_DIR, name), 'utf8');
  return { functionWords: functionWordsFile.parse(JSON.parse(read('function-words.json'))), names: wordList.parse(JSON.parse(read('names.json'))) };
}

export function readEntries(): Entry[] {
  const folder = join(LEXICON_DIR, 'entries');
  return readdirSync(folder)
    .filter((name) => name.endsWith('.txt'))
    .toSorted()
    .flatMap((name) => parseEntries(readFileSync(join(folder, name), 'utf8'), name));
}
