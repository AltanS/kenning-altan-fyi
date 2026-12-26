/**
 * Content commands: check the course, the word list and the sentence bank, and list what is there.
 *
 * They read files only. No subcommand may open the database or call the API. The one network call is the
 * blind solve, and only with --blind.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

import type { Command } from 'commander';

import { isLang, LANGS } from '#app/lib/lang';
import { blindConfig } from '../../scripts/content/checks/blind';
import { formatList } from '../../scripts/content/list';
import { loadCorpus } from '../../scripts/content/load';
import { buildContentPacks, writeContentPacks } from '../../scripts/content/pack/build';
import { eligible } from '../../scripts/content/pack/eligible';
import { buildBank } from '../../scripts/content/sentences/bank';
import { proofread } from '../../scripts/content/sentences/proofread';
import { downloadExports, exportsIn } from '../../scripts/content/sentences/tatoeba-files';
import { formatResult, isGreen, writeChecks } from '../../scripts/content/results';
import { REAL_TOOLS, runChecks } from '../../scripts/content/run';
import { printError } from '../lib/output';

interface SentenceFlags {
  from: string;
  download?: boolean;
  content: string;
}

interface BuildFlags {
  out: string;
  allowUnsolved?: boolean;
}

interface CheckFlags {
  blind?: boolean;
  write?: boolean;
  release?: boolean;
}

export function registerContentCommands(program: Command): void {
  const content = program.command('content').description('Check and build the course content');

  content
    .command('check <path>')
    .description('Run all checks on a content directory or on one unit file')
    .option('--blind', 'also run the blind solve (calls the endpoint in BLIND_BASE_URL, costs money)')
    .option('--write', 'write the passed checks into each unit file')
    .option('--release', 'a check that did not run is a failure')
    .action(async (path: string, flags: CheckFlags) => {
      await check(path, flags);
    });

  content
    .command('build [path]')
    .description('Build the course, word list and sentence packs from what passes the checks')
    .requiredOption('--out <folder>', 'the packs folder, outside the repository, shared with scripts/packs/build.ts')
    .option('--allow-unsolved', 'include units without the blind solve, for a preview and never for a release')
    .action(async (path: string | undefined, flags: BuildFlags) => {
      await build(path ?? 'content', flags);
    });

  content
    .command('sentences <lang>')
    .description('Build content/sentences/<lang>.jsonl from the Tatoeba exports (needs the word list)')
    .requiredOption('--from <folder>', 'folder with the export files, outside content/')
    .option('--download', 'fetch the export files that are missing')
    .option('--content <folder>', 'content tree with the word list', 'content')
    .action(async (lang: string, flags: SentenceFlags) => {
      await sentences(lang, flags);
    });

  content
    .command('list [path]')
    .description('List units, scenes, sentences and the word list per language')
    .action((path: string | undefined) => {
      const corpus = loadCorpus(path ?? 'content');
      console.log(formatList(corpus).join('\n'));
      if (corpus.findings.length === 0) return;
      printError(`${corpus.findings.length} file problems, see "content check"`);
      process.exitCode = 1;
    });
}

async function sentences(lang: string, flags: SentenceFlags): Promise<void> {
  if (!isLang(lang)) throw new Error(`lang must be one of: ${LANGS.join(', ')}`);
  const corpus = loadCorpus(flags.content);
  const concepts = corpus.concepts.flatMap((list) => list.value);
  if (concepts.length === 0) throw new Error(`no word list under ${flags.content}/lexicon, the bank keeps only its words`);
  if (flags.download === true) await downloadExports(flags.from, lang, (line) => console.log(line));
  const input = { lang, concepts, functionWords: corpus.functionWords, names: corpus.names, exports: exportsIn(flags.from) };
  const found = await buildBank(input);
  const rows = proofread(found, corpus.names, REAL_TOOLS);
  const directory = join(flags.content, 'sentences');
  mkdirSync(directory, { recursive: true });
  const file = join(directory, `${lang}.jsonl`);
  writeFileSync(file, rows.map((row) => `${JSON.stringify(row)}\n`).join(''));
  console.log(`${file}: ${rows.length} sentences, ${found.length - rows.length} rejected by the language tools`);
}

async function build(path: string, flags: BuildFlags): Promise<void> {
  const out = resolve(flags.out);
  const inRepository = relative(resolve(import.meta.dirname, '../..'), out);
  if (!inRepository.startsWith(`..${sep}`) && inRepository !== '..') throw new Error(`${out} is inside the repository, choose another folder`);
  const corpus = loadCorpus(path);
  const result = await runChecks(corpus, REAL_TOOLS);
  const broken = result.outcomes.filter((outcome) => outcome.status === 'not-run' && outcome.cause === 'missing-tool');
  if (broken.length > 0) throw new Error(`cannot build, a check cannot run: ${broken.map((outcome) => outcome.check).join(', ')}`);
  const content = eligible(corpus, result, { allowUnsolved: flags.allowUnsolved === true });
  const built = buildContentPacks(content, corpus.tags);
  writeContentPacks(out, built, new Date());
  const lines = built.files.map((file) => `built    ${file.entry.id} ${file.entry.version}, ${file.entry.files[0]?.bytes ?? 0} bytes`);
  console.log([...content.left.map((line) => `left out ${line}`), ...built.withheld.map((line) => `no pack  ${line}`), ...lines].join('\n'));
}

async function check(path: string, flags: CheckFlags): Promise<void> {
  const corpus = loadCorpus(path);
  const result = await runChecks(corpus, { ...REAL_TOOLS, blind: flags.blind === true ? blindConfig(process.env) : null });
  console.log(formatResult(result, process.cwd()).join('\n'));
  if (flags.write === true) writeChecks(result, corpus);
  if (!isGreen(result, flags.release === true)) process.exitCode = 1;
}
