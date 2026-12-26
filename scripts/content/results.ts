/** What a run means: the printout, the exit code, and the `checks` list of each unit file. */
import { readFileSync, writeFileSync } from 'node:fs';
import { relative } from 'node:path';

import type { Unit, UnitCheck } from '#app/lib/tutor/types';
import type { Corpus, Loaded } from './load';
import type { CheckName } from './report';
import type { RunResult } from './run';

/** With `release`, a check that did not run is a failure too. */
export function redReasons({ outcomes }: RunResult, release: boolean): string[] {
  return outcomes.flatMap((outcome) => {
    if (outcome.findings.length > 0) return [`${outcome.check} rejected something`];
    if (outcome.status === 'ran' || (!release && outcome.cause === 'missing-input')) return [];
    return [`${outcome.check} did not run (${outcome.cause.replace('-', ' ')})`];
  });
}

export function isGreen(result: RunResult, release: boolean): boolean {
  return redReasons(result, release).length === 0;
}

export function formatResult({ outcomes }: RunResult, cwd: string): string[] {
  const lines = outcomes.map((outcome) => {
    const count = outcome.findings.length;
    if (count > 0) return `${outcome.check.padEnd(12)} FAIL, ${count} rejected`;
    if (outcome.status === 'not-run') return `${outcome.check.padEnd(12)} NOT RUN: ${outcome.reason}`;
    return `${outcome.check.padEnd(12)} pass`;
  });
  const details = outcomes.flatMap((outcome) =>
    outcome.findings.map((finding) => `[${finding.check}] ${relative(cwd, finding.file)} ${finding.id}: ${finding.message}`),
  );
  return [...lines, ...details];
}

/** 'forms' is left out for the run as a whole when de, en or es forms have no table. Other units are proved. */
function isProved(outcome: RunResult['outcomes'][number], unit: Unit): boolean {
  if (outcome.status === 'ran') return true;
  return outcome.check === 'forms' && outcome.cause === 'missing-input' && (unit.lang === 'tr' || unit.items.every((item) => item.type !== 'form'));
}

/** Which checks mean something for a unit: LanguageTool has no Turkish, Zemberek nothing else. */
function applies(check: CheckName, unit: Unit): boolean {
  if (check === 'languagetool') return unit.lang !== 'tr';
  if (check === 'zemberek') return unit.lang === 'tr';
  return true;
}

export function passedChecks(result: RunResult, unit: Loaded<Unit>): UnitCheck[] {
  const passed: UnitCheck[] = result.outcomes
    .filter((outcome) => outcome.check !== 'blind2' && isProved(outcome, unit.value) && applies(outcome.check, unit.value))
    .filter((outcome) => outcome.findings.every((finding) => finding.file !== unit.file))
    .map((outcome) => outcome.check);
  // Only a record that still holds counts, whatever the file claims and whatever else ran.
  if (result.solved.has(unit.value.id)) passed.push('blind2');
  return unit.value.checks.includes('human') ? [...passed, 'human'] : passed;
}

/** Only the `checks` list changes, the author's formatting stays. */
function writeCheckList(file: string, checks: readonly UnitCheck[]): void {
  const list = checks.map((check) => `"${check}"`).join(', ');
  writeFileSync(file, readFileSync(file, 'utf8').replace(/"checks":\s*\[[^\]]*\]/u, `"checks": [${list}]`));
}

export function writeChecks(result: RunResult, corpus: Corpus): void {
  for (const unit of corpus.units.filter((loaded) => loaded.isTarget)) writeCheckList(unit.file, passedChecks(result, unit));
}

/** After a blind solve: 'blind2' is in the list of exactly the units whose record holds. */
export function markSolved(corpus: Corpus, solved: ReadonlySet<string>): void {
  for (const { file, value } of corpus.units.filter((loaded) => loaded.isTarget)) {
    const others = value.checks.filter((check) => check !== 'blind2');
    writeCheckList(file, solved.has(value.id) ? [...others, 'blind2'] : others);
  }
}
