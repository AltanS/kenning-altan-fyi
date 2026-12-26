/**
 * Content commands: check the course, the word list and the sentence bank, and list what is there.
 *
 * They read files only. No subcommand may open the database or call the API. The one network call is the
 * blind solve, and only with --blind.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

import type { Command } from 'commander';

import { isLang, LANGS } from '#app/lib/lang';
import { exportTasks } from '../../scripts/content/blind/export';
import { importAnswers, writeRecords } from '../../scripts/content/blind/import';
import { targetOwners, unsolvedReason } from '../../scripts/content/blind/owners';
import { blindConfig } from '../../scripts/content/checks/blind';
import { formatList } from '../../scripts/content/list';
import { phraseReviewPage, reviewPage } from '../../scripts/content/review/page';
import { loadCorpus } from '../../scripts/content/load';
import { buildContentPacks, writeContentPacks } from '../../scripts/content/pack/build';
import { eligible } from '../../scripts/content/pack/eligible';
import { buildBank } from '../../scripts/content/sentences/bank';
import { proofread } from '../../scripts/content/sentences/proofread';
import { downloadExports, exportsIn } from '../../scripts/content/sentences/tatoeba-files';
import { formatResult, markSolved, redReasons, writeChecks } from '../../scripts/content/results';
import { REAL_TOOLS, runChecks } from '../../scripts/content/run';
import { printError } from '../lib/output';

interface ExportFlags {
  out: string;
  all?: boolean;
  lang?: string;
}

interface ImportFlags {
  solver: string;
  content: string;
  write?: boolean;
}

interface ReviewFlags {
  out: string;
  content: string;
  questions?: string;
}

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

  registerBlindCommands(content.command('blind').description('The blind solve through files, without an API'));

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
    .command('review <lang>')
    .description('Write one HTML page for a person to read and mark on a phone: a language, or "phrases"')
    .requiredOption('--out <folder>', 'where the page goes, outside the content tree')
    .option('--content <path>', 'the content to show', 'content')
    .option('--questions <file>', "the author's open questions, FOR-THE-READER.md")
    .action((lang: string, flags: ReviewFlags) => {
      review(lang, flags);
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

function registerBlindCommands(blind: Command): void {
  blind
    .command('export <path>')
    .description('Write tasks without keys for a solver, with the instruction it gets')
    .requiredOption('--out <folder>', 'a new folder outside the content tree')
    .option('--all', 'also the items that are already solved as they are now')
    .option('--lang <lang>', 'only the course and scenes of one language')
    .action((path: string, flags: ExportFlags) => {
      exportBlind(path, flags);
    });

  blind
    .command('import <folder>')
    .description('Check the answers of one solver; with --write record them beside each unit')
    .requiredOption('--solver <family/model>', 'who answered, for example google/gemma-4-e4b')
    .option('--content <path>', 'the content that was exported', 'content')
    .option('--write', 'record the result; blind2 counts once two families solved every item and every refusal has a decision')
    .action((folder: string, flags: ImportFlags) => {
      importBlind(folder, flags);
    });
}

function exportBlind(path: string, flags: ExportFlags): void {
  const out = resolve(flags.out);
  const fromContent = relative(resolve(path), out);
  if (fromContent === '' || !fromContent.startsWith('..')) throw new Error(`${out} is inside ${path}, export outside the content tree`);
  const { lang } = flags;
  if (lang !== undefined && !isLang(lang)) throw new Error(`--lang must be one of: ${LANGS.join(', ')}`);
  const files = exportTasks(loadCorpus(path), { out, all: flags.all === true, only: lang });
  if (files.size === 0) {
    console.log('nothing to solve: every item is solved by two families as it is now');
    return;
  }
  console.log([...files].map(([name, count]) => `${join(out, name)}: ${count} exercises`).join('\n'));
  console.log(`give the solver ${join(out, 'INSTRUCTION.md')} and put its answers in a folder under ${out}`);
}

function importBlind(folder: string, flags: ImportFlags): void {
  const corpus = loadCorpus(flags.content);
  if (corpus.findings.length > 0) throw new Error(`${corpus.findings.length} file problems under ${flags.content}, see "content check"`);
  const imported = importAnswers(corpus, resolve(folder), flags.solver);
  const open = imported.owners.flatMap(({ owner, refused }) =>
    refused.filter((refusal) => !refusal.isDecided).map((refusal) => `refused  ${owner.id} ${refusal.item}: ${JSON.stringify(refusal.answer)}`),
  );
  console.log(open.join('\n'));
  console.log(`${imported.answered} answered, ${open.length} refused without a decision`);
  if (imported.missing.length > 0) console.log(`not answered: ${imported.missing.join(', ')}`);
  if (imported.changed.length > 0) console.log(`edited since the export, export again: ${imported.changed.join(', ')}`);
  if (flags.write !== true) return;
  writeRecords(imported);
  // Read again, so what is reported is what is on disk.
  const after = loadCorpus(flags.content);
  const states = targetOwners(after).map((owner) => ({ id: owner.id, reason: unsolvedReason(after, owner) }));
  markSolved(after, new Set(states.filter((state) => state.reason === null).map((state) => state.id)));
  console.log(states.map((state) => `${state.id}: ${state.reason ?? 'blind2 recorded'}`).join('\n'));
}

function writePage(out: string, name: string, page: string): string {
  mkdirSync(out, { recursive: true });
  const file = join(out, `review-${name}.html`);
  writeFileSync(file, page);
  return file;
}

function review(lang: string, flags: ReviewFlags): void {
  if (lang === 'phrases') {
    console.log(writePage(flags.out, lang, phraseReviewPage(loadCorpus(flags.content))));
    return;
  }
  if (!isLang(lang)) throw new Error(`lang must be one of: ${LANGS.join(', ')}, phrases`);
  const questions = flags.questions === undefined ? null : readFileSync(flags.questions, 'utf8');
  const file = writePage(flags.out, lang, reviewPage(loadCorpus(flags.content), { lang, questions }));
  console.log(`${file}${questions === null ? ', without open questions: pass --questions to add them' : ''}`);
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
  const reasons = redReasons(result, flags.release === true);
  if (reasons.length === 0) return;
  // The exit code never stands alone: a missing tool is not a finding, and reads like a pass above the fold.
  printError(`not green: ${reasons.join(', ')}`);
  process.exitCode = 1;
}
