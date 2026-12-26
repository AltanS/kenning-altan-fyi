/**
 * The export files of Tatoeba in one folder, and their download. The requests name nobody: a plain browser
 * User-Agent with the current Chrome major, and nothing else.
 */
import { existsSync, mkdirSync } from 'node:fs';
import { rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';

import { LANGS, type Lang } from '#app/lib/lang';
import { readLines } from '../../../cli/lib/importers/stream';
import { ISO3, type Exports } from './bank';

const BASE = 'https://downloads.tatoeba.org/exports/per_language';
const CHROME_VERSIONS = 'https://versionhistory.googleapis.com/v1/chrome/platforms/win/channels/stable/versions';

const fileOf = {
  sentences: (lang: Lang) => `${ISO3[lang]}_sentences_detailed.tsv.bz2`,
  cc0: (lang: Lang) => `${ISO3[lang]}_sentences_CC0.tsv.bz2`,
  links: (from: Lang, to: Lang) => `${ISO3[from]}-${ISO3[to]}_links.tsv.bz2`,
};

/** A missing file stops the run: a bank built from half the exports would look complete. */
function linesOf(folder: string, name: string): AsyncIterable<string> {
  const path = join(folder, name);
  if (!existsSync(path)) throw new Error(`${path} is missing, run again with --download`);
  return readLines(path);
}

async function* noLines(): AsyncGenerator<string> {}

export function exportsIn(folder: string): Exports {
  return {
    sentences: (lang) => linesOf(folder, fileOf.sentences(lang)),
    // Tatoeba has no CC0 export for a language without such sentences. Without it every row is CC BY,
    // the stricter licence.
    cc0: (lang) => (existsSync(join(folder, fileOf.cc0(lang))) ? linesOf(folder, fileOf.cc0(lang)) : noLines()),
    links: (from, to) => linesOf(folder, fileOf.links(from, to)),
  };
}

async function browserAgent(): Promise<string> {
  const response = await fetch(CHROME_VERSIONS);
  if (!response.ok) throw new Error(`Chrome version lookup answered HTTP ${response.status}`);
  const { versions } = z.object({ versions: z.array(z.object({ version: z.string() })).min(1) }).parse(await response.json());
  const [major = ''] = versions[0]?.version.split('.') ?? [];
  return `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36`;
}

/** Fetches what the bank of one language needs and is not there yet. */
export async function downloadExports(folder: string, lang: Lang, report: (line: string) => void): Promise<void> {
  mkdirSync(folder, { recursive: true });
  const others = LANGS.filter((other) => other !== lang);
  const wanted = [
    ...LANGS.flatMap((each) => [[each, fileOf.sentences(each)], [each, fileOf.cc0(each)]] as const),
    ...others.map((other) => [lang, fileOf.links(lang, other)] as const),
  ];
  const userAgent = await browserAgent();
  for (const [owner, name] of wanted) {
    const path = join(folder, name);
    if (existsSync(path)) continue;
    const url = `${BASE}/${ISO3[owner]}/${name}`;
    const response = await fetch(url, { headers: { 'user-agent': userAgent } });
    if (response.status === 404 && name === fileOf.cc0(owner)) {
      report(`no CC0 export: ${url}`);
      continue;
    }
    if (!response.ok || response.body === null) throw new Error(`${url} answered HTTP ${response.status}`);
    await writeFile(`${path}.part`, response.body);
    await rename(`${path}.part`, path);
    report(`downloaded ${url}`);
  }
}
