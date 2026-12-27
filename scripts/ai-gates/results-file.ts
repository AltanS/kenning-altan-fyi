/** app/lib/ai/tutor/results.json: what every test script writes, and the app reads. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { TestResult } from '#app/lib/ai/tutor/ask-table';
import { resultsSchema } from '#app/lib/ai/tutor/results-schema';
import { allAskHashes, REPO_DIR } from './hash';

export const RESULTS_FILE = join(REPO_DIR, 'app/lib/ai/tutor/results.json');

/** One run of one model on one move in one pair, whatever its numbers are. */
const nameOf = ({ family, modelId, move, lang, source }: TestResult): string => [family, move, lang, source ?? '-', modelId].join(' ');

/**
 * The new results in place of the old ones of the same runs. A result of another way of asking can never be shown again,
 * so it goes too.
 */
export function joinedResults(opts: { before: readonly TestResult[]; made: readonly TestResult[]; hashes: ReadonlySet<string> }): TestResult[] {
  const all = new Map([...opts.before, ...opts.made].map((result) => [nameOf(result), result]));
  return [...all].toSorted(([a], [b]) => (a < b ? -1 : 1)).map(([, result]) => result).filter((result) => opts.hashes.has(result.askHash));
}

export function readResults(path = RESULTS_FILE): TestResult[] {
  return existsSync(path) ? resultsSchema.parse(JSON.parse(readFileSync(path, 'utf8'))) : [];
}

export function keepResults(made: readonly TestResult[], path = RESULTS_FILE): void {
  const results = joinedResults({ before: readResults(path), made, hashes: new Set(Object.values(allAskHashes())) });
  writeFileSync(path, `${JSON.stringify(resultsSchema.parse(results), null, 2)}\n`);
}
