/**
 * Every right sentence, with every key filled in, is clean in LanguageTool (de, en, es). It runs offline
 * from nixpkgs: "nix shell nixpkgs#languagetool". A clean result proves little, a match proves something.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';

import { plain } from '#app/lib/lang';
import { rightSentences, type PlacedItem } from '../items';
import type { Corpus } from '../load';
import { collector, type Finding } from '../report';
import { ToolMissing } from '../zemberek/runner';
import { phraseTexts } from './phrases';

export interface Match {
  offset: number;
  length: number;
  message: string;
  rule: string;
  /** LanguageTool's own class of the match, for example "grammar", "misspelling" or "style". */
  issueType: string;
}

export type LanguageTool = (code: string, text: string) => Match[];

/** English is checked in two variants, and only what both flag counts: British and American words are both keys. */
const LT_LANGS = ['de', 'en', 'es'] as const;
type LtLang = (typeof LT_LANGS)[number];
const CODES = { de: ['de-DE'], en: ['en-US', 'en-GB'], es: ['es'] } satisfies Record<LtLang, string[]>;

interface Sentence {
  file: string;
  id: string;
  text: string;
}

/** Per word the lemmas of LanguageTool's tagger dictionary, in the order of the words. */
export type Tagger = (code: string, words: readonly string[]) => string[][];

const outputSchema = z.looseObject({
  matches: z.array(z.looseObject({ offset: z.number(), length: z.number(), message: z.string(), rule: z.looseObject({ id: z.string(), issueType: z.string().default('') }) })),
});

/** One run of the command line over a text, which it reads from a file. */
function runOn(text: string, flags: readonly string[]): string {
  const directory = mkdtempSync(join(tmpdir(), 'kenning-lt-'));
  try {
    const file = join(directory, 'sentences.txt');
    writeFileSync(file, text);
    const bin = process.env.LANGUAGETOOL_BIN ?? 'languagetool-commandline';
    const result = spawnSync(bin, [...flags, file], { encoding: 'utf8', maxBuffer: 1 << 28 });
    if (result.error !== undefined) throw new ToolMissing(`${bin} did not start: ${result.error.message}`);
    if (result.status !== 0) throw new Error(`LanguageTool failed: ${result.stderr}`);
    return result.stdout;
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

export const languageTool: LanguageTool = (code, text) => {
  const output = runOn(text, ['--json', '-c', 'utf-8', '-l', code]);
  const json = output.slice(output.indexOf('{'));
  return outputSchema.parse(JSON.parse(json)).matches.map((match) => ({ offset: match.offset, length: match.length, message: match.message, rule: match.rule.id, issueType: match.rule.issueType }));
};

/**
 * "<S> Annas[Anna/EIG:GEN,O] ..." One paragraph per word gives one such line per word. The first bracket
 * is the word, or its first part where the tokenizer cuts it ("Ali's"), which is the part with the lemma.
 */
export function parseTagged(output: string): string[][] {
  return output
    .split('\n')
    .filter((line) => line.startsWith('<S> '))
    .map((line) => {
      const entries = /^<S> [^[]*\[([^\]]*)\]/u.exec(line)?.[1]?.split(',') ?? [];
      // "lemma/TAG". Tags that start with "_" are chunk labels, entries without "/" are not readings.
      return Array.from(new Set(entries.flatMap((entry) => /^([^/<]+)\/(?!_)/u.exec(entry)?.[1] ?? [])));
    });
}

export const tagger: Tagger = (code, words) => {
  const lines = parseTagged(runOn(words.join('\n\n'), ['--taggeronly', '-c', 'utf-8', '-l', code]));
  if (lines.length !== words.length) throw new Error(`LanguageTool tagged ${lines.length} of ${words.length} words`);
  return lines;
};

function sentences(corpus: Corpus, items: readonly PlacedItem[], lang: LtLang): Sentence[] {
  const fromItems = items
    .filter((placed) => placed.isTarget && placed.lang === lang && placed.item.type !== 'form')
    .flatMap(({ file, item }) => rightSentences(item, lang).map((text) => ({ file, id: item.id, text })));
  const fromRules = corpus.units
    .filter((unit) => unit.isTarget && unit.value.lang === lang)
    .flatMap(({ file, value }) => value.rule.examples.map((example) => ({ file, id: 'rule', text: plain(example.target) })));
  const fromWords = corpus.concepts
    .filter((list) => list.isTarget)
    .flatMap(({ file, value }) => value.map((concept) => ({ file, id: concept.id, text: concept.example[lang] })));
  const fromBank = corpus.sentences
    .filter((list) => list.isTarget)
    .flatMap(({ file, value }) => value.filter((row) => row.lang === lang).map((row) => ({ file, id: row.id, text: row.text })));
  const fromPhrases = corpus.phrases
    .filter((list) => list.isTarget)
    .flatMap(({ file, value }) => value.flatMap((phrase) => phraseTexts(phrase, lang).map((text) => ({ file, id: phrase.id, text }))));
  return [...fromItems, ...fromRules, ...fromWords, ...fromBank, ...fromPhrases];
}

export function languageToolSentences(corpus: Corpus, items: readonly PlacedItem[]): number {
  return LT_LANGS.reduce((total, lang) => total + sentences(corpus, items, lang).length, 0);
}

export function checkLanguageTool(corpus: Corpus, items: readonly PlacedItem[], tool: LanguageTool, into: Finding[]): void {
  for (const lang of LT_LANGS) {
    const list = sentences(corpus, items, lang);
    if (list.length === 0) continue;
    checkLanguage(list, CODES[lang], new Set(corpus.names), tool, into);
  }
}

/** What a match says about one sentence. Some rules only state a preference, or look at the text as a whole. */
function isFault({ issueType, rule }: Match): boolean {
  // Style is not a fault of a key: a colloquial answer is meant to be accepted, and "three sentences start
  // with the same word" only means that the sentences were checked in one file.
  if (issueType === 'style') return false;
  // A coherency rule compares spellings across the whole text ("yogurt" here, "yoghurt" there). These are
  // unrelated sentences, and both spellings are right.
  if (rule.endsWith('_COHERENCY')) return false;
  // British "apologise" is right, and this rule says so itself. It only offers the Oxford spelling.
  return rule !== 'OXFORD_SPELLING_Z_NOT_S';
}

function checkLanguage(list: readonly Sentence[], codes: readonly string[], names: ReadonlySet<string>, tool: LanguageTool, into: Finding[]): void {
  // One run per language: paragraphs, so no rule reaches across two sentences.
  const text = list.map((sentence) => sentence.text).join('\n\n');
  let start = 0;
  const starts = list.map((sentence) => {
    const own = start;
    start += sentence.text.length + 2;
    return own;
  });
  const [first = [], ...others] = codes.map((code) => tool(code, text).filter(isFault));
  const inAll = first.filter((match) => others.every((matches) => matches.some((other) => other.offset === match.offset)));
  const reported = new Set<string>();
  for (const match of inAll) {
    const index = starts.findLastIndex((own) => own <= match.offset);
    const sentence = list[index];
    if (sentence === undefined) continue;
    const flagged = text.slice(match.offset, match.offset + match.length);
    const key = `${sentence.id} ${match.rule} ${flagged}`;
    if (names.has(flagged) || reported.has(key)) continue;
    reported.add(key);
    collector('languagetool', sentence.file, into)(sentence.id, `${match.message} [${match.rule}: "${flagged}"] in: ${sentence.text}`);
  }
}
