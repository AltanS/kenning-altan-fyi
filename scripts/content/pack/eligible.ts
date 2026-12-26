/**
 * What may go into a pack: a unit, scene, concept or sentence with no finding, whose checks all ran.
 * The checks run again at build time, so a file edited after its last check does not slip in.
 */
import type { Concept, Phrase, SentenceRow } from '#app/lib/dictionary/contracts';
import type { Scene, Unit, UnitCheck } from '#app/lib/tutor/types';
import type { Corpus, Loaded } from '../load';
import { passedChecks } from '../results';
import type { RunResult } from '../run';

export interface Eligible {
  units: Unit[];
  scenes: Scene[];
  concepts: Concept[];
  phrases: Phrase[];
  sentences: SentenceRow[];
  /** One line per thing that is left out, with the reason. */
  left: string[];
}

export interface EligibleOptions {
  /** Ship a unit that the blind solve has not passed. For a preview, never for a release. */
  allowUnsolved: boolean;
}

function neededChecks(unit: Unit): UnitCheck[] {
  const tool: UnitCheck = unit.lang === 'tr' ? 'zemberek' : 'languagetool';
  return ['schema', 'keys', 'forms', 'vocabulary', tool];
}

function missingChecks(result: RunResult, loaded: Loaded<Unit>, { allowUnsolved }: EligibleOptions): UnitCheck[] {
  const passed = passedChecks(result, loaded);
  const missing = neededChecks(loaded.value).filter((check) => !passed.includes(check));
  // The blind solve is not repeated here: its record counts while it still holds.
  return allowUnsolved || passed.includes('blind2') ? missing : [...missing, 'blind2'];
}

export function eligible(corpus: Corpus, result: RunResult, options: EligibleOptions): Eligible {
  const findings = result.outcomes.flatMap((outcome) => outcome.findings);
  const failedFiles = new Set(findings.map((finding) => finding.file));
  const failedRows = new Set(findings.map((finding) => `${finding.file} ${finding.id}`));
  const left: string[] = [];

  const passing = corpus.units.filter((loaded) => {
    const missing = missingChecks(result, loaded, options);
    if (missing.length > 0) left.push(`unit ${loaded.value.id}: not passed: ${missing.join(', ')}`);
    return missing.length === 0;
  });
  // The pack states what was proved at this build, not what the file claims.
  const units = withRequired(passing.map((loaded) => Object.assign({}, loaded.value, { checks: passedChecks(result, loaded) })), left);
  const included = new Set(units.map((unit) => unit.id));

  const scenes = corpus.scenes.flatMap(({ file, value }) => {
    const problem = sceneProblem({ scene: value, hasFindings: failedFiles.has(file), included, isSolved: options.allowUnsolved || result.solved.has(value.id) });
    if (problem === null) return [value];
    left.push(`scene ${value.id}: ${problem}`);
    return [];
  });

  const keep = <Row extends { id: string }>(lists: readonly Loaded<Row[]>[], name: string): Row[] => {
    const all = lists.flatMap(({ file, value }) => value.map((row) => ({ file, row })));
    const kept = all.filter(({ file, row }) => !failedRows.has(`${file} ${row.id}`)).map(({ row }) => row);
    if (kept.length < all.length) left.push(`${name}: ${all.length - kept.length} of ${all.length} have findings`);
    return kept;
  };

  return {
    units,
    scenes,
    concepts: keep(corpus.concepts, 'word list'),
    phrases: keep(corpus.phrases, 'phrases'),
    sentences: keep(corpus.sentences, 'sentences'),
    left,
  };
}

function sceneProblem({ scene, hasFindings, included, isSolved }: { scene: Scene; hasFindings: boolean; included: ReadonlySet<string>; isSolved: boolean }): string | null {
  if (hasFindings) return 'it has findings';
  if (!included.has(scene.after)) return `unit ${scene.after} is not in the pack`;
  return isSolved ? null : 'not passed: blind2';
}

/** A unit ships only with every unit it requires. */
function withRequired(units: readonly Unit[], left: string[]): Unit[] {
  const kept: Unit[] = [];
  const ids = new Set<string>();
  for (const unit of units.toSorted((a, b) => a.order - b.order)) {
    const absent = unit.requires.filter((id) => !ids.has(id));
    if (absent.length > 0) {
      left.push(`unit ${unit.id}: it requires ${absent.join(', ')}, which is not in the pack`);
      continue;
    }
    ids.add(unit.id);
    kept.push(unit);
  }
  return kept;
}
