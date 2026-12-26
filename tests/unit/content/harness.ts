/** Copies a fixture unit into a scratch directory, lets a test damage it, and runs the checks on it. */
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { unitSchema, tagFileSchema } from '../../../content/schema.ts';
import type { Concept } from '../../../app/lib/dictionary/contracts.ts';
import type { Unit } from '../../../app/lib/tutor/types.ts';
import { loadCorpus } from '../../../scripts/content/load.ts';
import { runChecks, type Tools } from '../../../scripts/content/run.ts';
import type { CheckName, CheckOutcome } from '../../../scripts/content/report.ts';
import { ToolMissing } from '../../../scripts/content/zemberek/runner.ts';

const FIXTURES = join(import.meta.dirname, 'fixtures');

/** No Java here: what Zemberek and LanguageTool say is tested with fakes that answer. */
export const NO_TOOLS: Tools = {
  morphology: {
    analyse: () => {
      throw new ToolMissing('no java in this test');
    },
    generate: () => [],
  },
  languageTool: () => [],
  tagger: () => [],
  blind: null,
};

export function readUnit(lang: 'tr' | 'de'): Unit {
  const name = lang === 'tr' ? 'tr.a1.05' : 'de.a1.08';
  return unitSchema.parse(JSON.parse(readFileSync(join(FIXTURES, lang, `${name}.json`), 'utf8')));
}

export function writeTree(unit: Unit, extra: Record<string, string> = {}): string {
  const directory = mkdtempSync(join(tmpdir(), 'kenning-content-'));
  const tags = tagFileSchema.parse(JSON.parse(readFileSync(join(FIXTURES, unit.lang, 'tags.json'), 'utf8')));
  writeFileSync(join(directory, 'tags.json'), JSON.stringify(tags));
  writeFileSync(join(directory, `${unit.id}.json`), JSON.stringify(unit));
  for (const [name, text] of Object.entries(extra)) {
    mkdirSync(dirname(join(directory, name)), { recursive: true });
    writeFileSync(join(directory, name), text);
  }
  return directory;
}

export async function outcomesOf(directory: string, tools: Tools = NO_TOOLS): Promise<CheckOutcome[]> {
  const { outcomes } = await runChecks(loadCorpus(directory), tools);
  return outcomes;
}

export function messages(outcomes: readonly CheckOutcome[], check: CheckName): string[] {
  return outcomes.filter((outcome) => outcome.check === check).flatMap((outcome) => outcome.findings.map((finding) => `${finding.id}: ${finding.message}`));
}

/** A concept of the word list with an empty word in every language that the test does not care about. */
export function concept(id: string, words: Partial<Concept['words']>, more: Partial<Concept> = {}): Concept {
  const word = { lemma: id, forms: {} };
  const same = { en: id, de: id, es: id, tr: id };
  return { id, topic: 'home', band: 1, pos: 'phrase', words: { en: word, de: word, es: word, tr: word, ...words }, example: same, exampleForm: same, ...more };
}
