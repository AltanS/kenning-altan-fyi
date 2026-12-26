/**
 * Content commands: check the course, the word list and the sentence bank, and list what is there.
 *
 * They read files only. No subcommand may open the database or call the API. The one network call is the
 * blind solve, and only with --blind.
 */
import type { Command } from 'commander';

import { blindConfig } from '../../scripts/content/checks/blind';
import { formatList } from '../../scripts/content/list';
import { loadCorpus } from '../../scripts/content/load';
import { formatResult, isGreen, writeChecks } from '../../scripts/content/results';
import { REAL_TOOLS, runChecks } from '../../scripts/content/run';
import { printError } from '../lib/output';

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

async function check(path: string, flags: CheckFlags): Promise<void> {
  const corpus = loadCorpus(path);
  const result = await runChecks(corpus, { ...REAL_TOOLS, blind: flags.blind === true ? blindConfig(process.env) : null });
  console.log(formatResult(result, process.cwd()).join('\n'));
  if (flags.write === true) writeChecks(result, corpus);
  if (!isGreen(result, flags.release === true)) process.exitCode = 1;
}
