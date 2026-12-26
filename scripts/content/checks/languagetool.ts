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

const outputSchema = z.looseObject({
  matches: z.array(z.looseObject({ offset: z.number(), length: z.number(), message: z.string(), rule: z.looseObject({ id: z.string(), issueType: z.string().default('') }) })),
});

export const languageTool: LanguageTool = (code, text) => {
  const directory = mkdtempSync(join(tmpdir(), 'kenning-lt-'));
  try {
    const file = join(directory, 'sentences.txt');
    writeFileSync(file, text);
    const bin = process.env.LANGUAGETOOL_BIN ?? 'languagetool-commandline';
    const result = spawnSync(bin, ['--json', '-c', 'utf-8', '-l', code, file], { encoding: 'utf8', maxBuffer: 1 << 28 });
    if (result.error !== undefined) throw new ToolMissing(`${bin} did not start: ${result.error.message}`);
    if (result.status !== 0) throw new Error(`LanguageTool failed: ${result.stderr}`);
    const json = result.stdout.slice(result.stdout.indexOf('{'));
    return outputSchema.parse(JSON.parse(json)).matches.map((match) => ({ offset: match.offset, length: match.length, message: match.message, rule: match.rule.id, issueType: match.rule.issueType }));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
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
  return [...fromItems, ...fromRules, ...fromWords, ...fromBank];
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

function checkLanguage(list: readonly Sentence[], codes: readonly string[], names: ReadonlySet<string>, tool: LanguageTool, into: Finding[]): void {
  // One run per language: paragraphs, so no rule reaches across two sentences.
  const text = list.map((sentence) => sentence.text).join('\n\n');
  let start = 0;
  const starts = list.map((sentence) => {
    const own = start;
    start += sentence.text.length + 2;
    return own;
  });
  const perCode = codes.map((code) => tool(code, text));
  const [first = [], ...others] = perCode;
  // Style is not a fault of a key: a colloquial answer is meant to be accepted, and "three sentences start
  // with the same word" only means that the sentences were checked in one file.
  const inAll = first
    .filter((match) => match.issueType !== 'style')
    .filter((match) => others.every((matches) => matches.some((other) => other.offset === match.offset)));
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
