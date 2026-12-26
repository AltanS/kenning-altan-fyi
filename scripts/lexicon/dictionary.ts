/**
 * Compares the articles, plurals and verb forms of the word list with LanguageTool's dictionaries.
 *
 *   LANGUAGETOOL_BIN=<path to languagetool-commandline> node --import tsx scripts/lexicon/dictionary.ts
 *
 * Red when there is a finding that is not in exceptions/dictionary.ts. A word that the dictionary does not have
 * is a finding too: a form that the rules got wrong (maked) is mostly no word at all.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildConcept } from './concept.ts';
import { articleClaims, askedAs, type Claim, compare, formClaims, type Readings, TAGGED, type TaggedLang } from './dictionary-claims.ts';
import { DICTIONARY_IS_WRONG, NOT_IN_THE_DICTIONARY } from './exceptions/dictionary.ts';
import { readEntries, readInventory } from './source.ts';

const CODES = { de: 'de-DE', es: 'es', en: 'en-GB' } satisfies Record<TaggedLang, string>;

/** "<S> sin[sin/SPS00] vaca[vaca/NCFS000,</S>]": the tags of the last word of each paragraph. */
export function parseReadings(output: string, asked: readonly string[]): Readings {
  const lines = output.split('\n').filter((line) => line.startsWith('<S> '));
  if (lines.length !== asked.length) throw new Error('LanguageTool tagged ' + lines.length + ' of ' + asked.length + ' words');
  return new Map(
    lines.map((line, index) => {
      const [, token = '', inside = ''] = /([^\s[\]]+)\[([^\]]*)\]\s*$/u.exec(line) ?? [];
      const text = asked[index] ?? '';
      const tags = inside.split(',').flatMap((reading) => /^[^/<]+\/(.+)$/u.exec(reading)?.[1] ?? []);
      return [text, token === text.split(' ').at(-1) ? tags : []];
    }),
  );
}

function readingsOf(bin: string, lang: TaggedLang, asked: readonly string[]): Readings {
  const folder = mkdtempSync(join(tmpdir(), 'kenning-dictionary-'));
  try {
    const path = join(folder, 'words.txt');
    writeFileSync(path, asked.join('\n\n') + '\n');
    const result = spawnSync(bin, ['--taggeronly', '-c', 'utf-8', '-l', CODES[lang], path], { encoding: 'utf8', maxBuffer: 1 << 28 });
    if (result.error !== undefined) throw new Error('tool missing: ' + bin + ' did not start, ' + result.error.message);
    if (result.status !== 0) throw new Error('LanguageTool failed: ' + result.stderr);
    return parseReadings(result.stdout, asked);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

const keyOf = (claim: Claim): string => claim.id + ' ' + claim.lang + ' ' + claim.slot;

function show(claim: Claim, readings: Readings): string {
  const known = [...new Set(readings.get(askedAs(claim)) ?? [])].slice(0, 6).join(' ');
  return keyOf(claim) + ': "' + claim.word + '" is not ' + claim.tag.source + ', ' + (known === '' ? 'the dictionary does not have this word' : 'the dictionary has ' + known);
}

function main(bin: string): void {
  const rows = readInventory();
  const byId = new Map(rows.map((row) => [row.id, row]));
  const concepts = readEntries().flatMap((entry) => {
    const row = byId.get(entry.id);
    return row === undefined ? [] : [buildConcept(row, entry)];
  });
  const claims = [...rows.flatMap(articleClaims), ...concepts.flatMap(formClaims)];
  let open = 0;
  for (const lang of TAGGED) {
    const own = claims.filter((claim) => claim.lang === lang);
    const readings = readingsOf(bin, lang, [...new Set(own.map(askedAs))]);
    const { differences, unknown } = compare(own, readings);
    const fresh = [...differences.filter((claim) => !DICTIONARY_IS_WRONG.has(keyOf(claim))), ...unknown.filter((claim) => !NOT_IN_THE_DICTIONARY.has(keyOf(claim)))];
    open += fresh.length;
    console.log(lang + ': ' + own.length + ' claims, ' + differences.length + ' differences, ' + unknown.length + ' not in the dictionary, ' + fresh.length + ' of these are new.');
    for (const claim of fresh) console.error(show(claim, readings));
  }
  if (open > 0) process.exitCode = 1;
}

if (import.meta.main) {
  const bin = process.env['LANGUAGETOOL_BIN'];
  if (bin === undefined || bin === '') {
    console.error('tool missing: set LANGUAGETOOL_BIN to the languagetool-commandline of LanguageTool.');
    process.exitCode = 1;
  } else {
    main(bin);
  }
}
