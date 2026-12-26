/** Runs every check over a corpus. Tools come in as ports, so the tests can run without Java. */
import { LANGS } from '#app/lib/lang';
import { targetOwners, unsolvedReason } from './blind/owners';
import { checkBlind, type BlindConfig } from './checks/blind';
import { checkConcepts } from './checks/concepts';
import { checkFormTables, formItemsNeedingTable } from './checks/forms';
import { checkLanguageTool, languageTool, languageToolSentences, tagger, type LanguageTool, type Tagger } from './checks/languagetool';
import { checkMarks } from './checks/marks';
import { checkMix } from './checks/mix';
import { checkPhrases } from './checks/phrases';
import { checkSentenceRows, shownBySentences } from './checks/sentences';
import { checkTalk } from './checks/talk';
import { checkTurkishDrill } from './checks/tr-drill';
import { checkTurkish } from './checks/turkish';
import { checkScene, checkUnit, courseForms } from './checks/unit-rules';
import { reportUnknown, shownByCourse } from './checks/vocabulary';
import { readCurriculum } from './curriculum';
import { placedItems, type PlacedItem } from './items';
import type { Corpus } from './load';
import { CHECK_NAMES, collector, type CheckName, type CheckOutcome, type Finding, type SkipCause } from './report';
import { ToolMissing, zemberek, type Morphology } from './zemberek/runner';

export interface Tools {
  morphology: Morphology;
  languageTool: LanguageTool;
  tagger: Tagger;
  /** null: the blind solve was not asked for. A reason: asked for, but not configured. */
  blind: BlindConfig | { reason: string } | null;
}

export const REAL_TOOLS: Tools = { morphology: zemberek, languageTool, tagger, blind: null };

interface Skip {
  cause: SkipCause;
  reason: string;
}

export interface RunResult {
  outcomes: CheckOutcome[];
  /** The units and scenes whose recorded blind solve holds for them as they are now. */
  solved: ReadonlySet<string>;
}

export async function runChecks(corpus: Corpus, tools: Tools): Promise<RunResult> {
  const findings: Finding[] = [...corpus.findings];
  const skips = new Map<CheckName, Skip>();
  const items = placedItems(corpus);
  checkMarks([...corpus.units, ...corpus.scenes, ...corpus.concepts, ...corpus.phrases], findings);
  checkCourse(corpus, findings);
  checkMixes(corpus, findings);
  checkConcepts(corpus, findings);
  checkSentenceRows(corpus, findings);
  checkPhrases(corpus, findings);
  checkForms(corpus, items, tools.morphology, findings, skips);
  checkWordList(corpus, tools, findings, skips);
  checkProse(corpus, items, tools.languageTool, findings, skips);
  await checkSolvers(corpus, items, tools.blind, findings, skips);
  const outcomes = CHECK_NAMES.map((check): CheckOutcome => {
    const own = findings.filter((finding) => finding.check === check);
    const skip = skips.get(check);
    if (skip === undefined) return { check, status: 'ran', findings: own };
    return { check, status: 'not-run', cause: skip.cause, reason: skip.reason, findings: own };
  });
  const solved = new Set(targetOwners(corpus).filter((owner) => unsolvedReason(corpus, owner) === null).map((owner) => owner.id));
  return { outcomes, solved };
}

/** Without an endpoint the recorded solves speak. A missing or stale one fails a release, nothing else. */
function checkRecords(corpus: Corpus, skips: Map<CheckName, Skip>): void {
  const open = targetOwners(corpus).flatMap((owner) => {
    const reason = unsolvedReason(corpus, owner);
    return reason === null ? [] : [`${owner.id}: ${reason}`];
  });
  if (open.length > 0) skips.set('blind2', { cause: 'missing-input', reason: `${open.join('; ')}. See "content blind export"` });
}

function checkCourse(corpus: Corpus, findings: Finding[]): void {
  const units = corpus.units.map((loaded) => loaded.value);
  const contextFor = (file: string, lang: (typeof LANGS)[number]) => ({ file, tags: corpus.tags.get(lang) ?? [], knownForms: courseForms(units, lang) });
  for (const { file, value, isTarget } of corpus.units) {
    if (isTarget) checkUnit(value, contextFor(file, value.lang), findings);
  }
  for (const { file, value, isTarget } of corpus.scenes) {
    if (!isTarget) continue;
    checkScene(value, contextFor(file, value.lang), findings);
    checkTalk(value, collector('schema', file, findings));
  }
}

function checkMixes(corpus: Corpus, findings: Finding[]): void {
  const curriculum = readCurriculum();
  for (const { file, value, isTarget } of corpus.units) {
    if (!isTarget) continue;
    const say = collector('schema', file, findings);
    const plan = curriculum.get(value.id);
    if (plan === undefined) say(value.id, 'content/CURRICULUM.md has no unit with this id');
    else checkMix(value, plan, say);
  }
}

/** Runs a check that needs a tool, and records a missing tool instead of passing. */
function withTool(names: readonly CheckName[], skips: Map<CheckName, Skip>, work: () => void): void {
  try {
    work();
  } catch (error) {
    if (!(error instanceof ToolMissing)) throw error;
    for (const name of names) skips.set(name, { cause: 'missing-tool', reason: error.message });
  }
}

function checkForms(corpus: Corpus, items: PlacedItem[], morphology: Morphology, findings: Finding[], skips: Map<CheckName, Skip>): void {
  checkTurkishDrill(items, findings);
  const hasTurkish = items.some((placed) => placed.lang === 'tr' && placed.isTarget) || corpus.concepts.some((list) => list.isTarget) || corpus.sentences.some((list) => list.isTarget) || corpus.phrases.some((list) => list.isTarget);
  if (hasTurkish) withTool(['zemberek', 'forms'], skips, () => checkTurkish(corpus, items, morphology, findings));
  if (formItemsNeedingTable(items).length === 0) return;
  if (corpus.concepts.length === 0) {
    if (!skips.has('forms')) skips.set('forms', { cause: 'missing-input', reason: 'no word list, so de, en and es form items are not proved' });
    return;
  }
  checkFormTables(corpus, items, findings);
}

function checkWordList(corpus: Corpus, tools: Tools, findings: Finding[], skips: Map<CheckName, Skip>): void {
  if (corpus.concepts.length === 0) {
    skips.set('vocabulary', { cause: 'missing-input', reason: 'no word list under content/lexicon' });
    return;
  }
  withTool(['vocabulary'], skips, () => reportUnknown(corpus, [...shownByCourse(corpus, findings), ...shownBySentences(corpus, findings)], tools));
}

function checkProse(corpus: Corpus, items: PlacedItem[], tool: LanguageTool, findings: Finding[], skips: Map<CheckName, Skip>): void {
  if (languageToolSentences(corpus, items) === 0) return;
  withTool(['languagetool'], skips, () => checkLanguageTool(corpus, items, tool, findings));
}

async function checkSolvers(corpus: Corpus, items: PlacedItem[], blind: Tools['blind'], findings: Finding[], skips: Map<CheckName, Skip>): Promise<void> {
  if (blind === null) return checkRecords(corpus, skips);
  if ('reason' in blind) {
    skips.set('blind2', { cause: 'missing-tool', reason: blind.reason });
    return;
  }
  const units = corpus.units.map((loaded) => loaded.value);
  await checkBlind(items, blind, (lang) => courseForms(units, lang), findings);
}
