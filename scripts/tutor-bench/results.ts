/**
 * Turns the judged runs of the bench into the test results that the app shows. The results of other runs stay.
 *
 *   node --import tsx scripts/tutor-bench/results.ts [--talks <folder of run.ts>] [--after <folder of after-talk.ts>]
 *
 * A run counts when the ask table asks its model in that way today. A line that both judges read is a sample, and the
 * counts are the mean of the two. Lines that a guard of today would stop are left out: no learner sees them.
 */
import { resolve } from 'node:path';

import type { TalkLine } from '#app/lib/ai/contracts';
import { ASK_TABLE, isWithinLimits, rowOf, type AskStyle, type TestResult, type TutorMove } from '#app/lib/ai/tutor/ask-table';
import { knownInScene, plainFailure } from '#app/lib/ai/tutor/talk/plain';
import { one, parseFlags } from '../ai-gates/args';
import { hashOfStyle, itemsHash } from '../ai-gates/hash';
import { keepResults } from '../ai-gates/results-file';
import { readAfterRecords, type AfterRecord } from './after-records';
import { readAfterVerdicts, textsOf } from './after-verdicts';
import type { BenchRecord, Way } from './drive';
import { singleTalkJobs, wholeTalkJobs, type TalkJob } from './jobs';
import { keyedAs, readLearnerLines } from './learner-lines';
import { CLOUD_MODELS } from './models';
import { allRecords, recordKey } from './records';
import { JUDGES, judgedPath, readVerdicts } from './verdicts';

type Mark = 'fine' | 'odd' | 'wrong';

/** One text and the mark of each judge. */
interface Sample {
  result: Omit<TestResult, 'samples' | 'wrong' | 'misfit'>;
  marks: Mark[];
}

const CLOUD_IDS = new Set(CLOUD_MODELS.map(({ id }) => id));
const isCloud = (model: string): boolean => CLOUD_IDS.has(model);

function styleOfModel(move: TutorMove, model: string): AskStyle {
  const { cls, asks } = rowOf(model, isCloud(model) ? 'cloud' : 'device');
  return { ...ASK_TABLE[move][cls], ...asks?.[move] };
}

function headOf(opts: Pick<TestResult, 'move' | 'lang' | 'askHash' | 'itemsHash'> & { model: string }): Sample['result'] {
  const { model, ...rest } = opts;
  const family = rowOf(model, isCloud(model) ? 'cloud' : 'device').family;
  return { family, modelId: model, via: isCloud(model) ? 'bench' : 'device', ...rest, source: null, judges: JUDGES, readBy: '', readAt: '' };
}

// ───────────────────────── talks ─────────────────────────

/** The name that the bench gave to the way of this row. */
function benchWay({ way, factsAgain }: AskStyle): Way {
  if (way === 'guided') return 'A';
  return factsAgain ? 'C' : 'B';
}

/** The numbers of the turns that count, with what each judge said about them. */
function marksOfTalk(ref: string, verdicts: readonly ReadonlyMap<string, Map<number, Mark>>[]): Map<number, Mark[]> {
  const [first, ...others] = verdicts.map((byRef) => byRef.get(ref) ?? new Map<number, Mark>());
  const numbers = [...(first?.keys() ?? [])].filter((turn) => others.every((marks) => marks.has(turn)));
  return new Map(numbers.map((turn) => [turn, [first, ...others].flatMap((marks) => marks?.get(turn) ?? [])]));
}

function talkVerdicts(dir: string, judge: string): Map<string, Map<number, Mark>> {
  const all = ['single', 'talks'].flatMap((set) => readVerdicts(judgedPath(dir, set, judge)));
  return new Map(
    all.map(({ ref, judged, flagged }) => [
      ref,
      new Map(judged.map((turn): [number, Mark] => [turn, flagged.find((flag) => flag.turn === turn)?.verdict ?? 'fine'])),
    ]),
  );
}

/** The turns of a talk whose line the app would show today. */
function shownTurns({ row, job, style }: { row: BenchRecord; job: TalkJob; style: AskStyle }): Set<number> {
  const { talk } = job.item.scene;
  if (talk === undefined) throw new Error(`${job.item.id} has no card for a talk.`);
  const heard: TalkLine[] = [{ who: 'partner', text: talk.opening }];
  const shown = new Set<number>();
  for (const [at, { says, line }] of (row.turns ?? []).entries()) {
    heard.push({ who: 'learner', text: says });
    if (line === null) continue;
    const input = { move: 'talk-scene' as const, lang: row.target, known: knownInScene(talk), guards: style.guards, text: line, heard };
    // The guards of the guided way ran in the bench already.
    if (style.way === 'guided' || plainFailure(input) === null) shown.add(at + 1);
    heard.push({ who: 'partner', text: line });
  }
  return shown;
}

function talkSamples(dir: string): Sample[] {
  const verdicts = JUDGES.map((judge) => talkVerdicts(dir, judge));
  const jobs = new Map([
    ...singleTalkJobs().map((job) => [`single|${job.item.id}`, job] as const),
    ...wholeTalkJobs().map((job) => [`talks|${job.item.id}`, job] as const),
  ]);
  return allRecords(dir).flatMap((row) => {
    if (row.feature !== 'talk') return [];
    const style = styleOfModel('talk-scene', row.model);
    if (benchWay(style) !== row.way) return [];
    const job = jobs.get(`${row.set}|${row.itemId}`);
    if (job === undefined) throw new Error(`No item for ${recordKey(row)}.`);
    const shown = shownTurns({ row, job, style });
    const askHash = hashOfStyle({ move: 'talk-scene', style });
    const result = headOf({ model: row.model, move: 'talk-scene', lang: row.target, askHash, itemsHash: itemsHash('talk', row.target) });
    const marks = marksOfTalk([row.model, row.way, recordKey(row)].join('|'), verdicts);
    return [...marks].filter(([turn]) => shown.has(turn)).map(([, given]) => ({ result, marks: given }));
  });
}

// ───────────────────────── what follows a talk ─────────────────────────

/** What the key says about each text of an answer. A suggestion for a right line is true, and nobody needed it. */
function keyMarks(record: AfterRecord): Mark[] {
  if (record.move === 'corrections') {
    const file = readLearnerLines(record.lang);
    return record.shown.map((suggestion) => (keyedAs(file, suggestion) === 'not-needed' ? 'odd' : 'fine'));
  }
  if (record.shown === null) return [];
  return [record.shown.couldBeRight === record.id.startsWith('right-') ? 'fine' : 'wrong'];
}

const MARKS: readonly Mark[] = ['fine', 'odd', 'wrong'];
const worst = (marks: readonly Mark[]): Mark => marks.reduce((a, b) => (MARKS.indexOf(b) > MARKS.indexOf(a) ? b : a), 'fine');

function afterSamples(dir: string): Sample[] {
  const verdicts = JUDGES.map((judge) => new Map(readAfterVerdicts(dir, judge).map((verdict) => [verdict.ref, verdict.flagged])));
  return readAfterRecords(dir).flatMap((record) => {
    const { model, move, lang, askHash } = record;
    const keyed = keyMarks(record);
    const result = headOf({ model, move, lang, askHash, itemsHash: record.itemsHash });
    return textsOf(record).flatMap(({ ref }, at) => {
      const given = verdicts.map((byRef) => byRef.get(ref)).filter((flagged) => flagged !== undefined);
      if (given.length < JUDGES.length) return [];
      return [{ result, marks: given.map((flagged) => worst([keyed[at] ?? 'fine', ...flagged.map(({ verdict }) => verdict)])) }];
    });
  });
}

// ───────────────────────── counting ─────────────────────────

function counted(samples: readonly Sample[]): TestResult[] {
  const groups = new Map<string, Sample[]>();
  for (const sample of samples) {
    const { modelId, move, lang, askHash } = sample.result;
    const key = [move, modelId, lang, askHash].join('|');
    groups.set(key, [...(groups.get(key) ?? []), sample]);
  }
  return [...groups.values()].flatMap((group) => {
    const [first] = group;
    if (first === undefined) return [];
    const mean = (mark: Mark): number => Math.round(group.flatMap(({ marks }) => marks).filter((given) => given === mark).length / JUDGES.length);
    return [{ ...first.result, samples: group.length, wrong: mean('wrong'), misfit: mean('odd') }];
  });
}

const flags = parseFlags(process.argv.slice(2), ['talks', 'after']);
const [talks, after] = [one(flags, 'talks'), one(flags, 'after')];
const results = counted([...(talks === undefined ? [] : talkSamples(resolve(talks))), ...(after === undefined ? [] : afterSamples(resolve(after)))]);
if (results.length === 0) throw new Error('Nothing is judged there. Give --talks or --after.');
keepResults(results);
for (const { move, modelId, lang, samples, wrong, misfit } of results.toSorted((a, b) => (a.move + a.modelId < b.move + b.modelId ? -1 : 1))) {
  console.log([move, modelId, lang, samples, wrong, misfit, isWithinLimits({ samples, wrong, misfit }) ? 'within' : 'over'].join('\t'));
}
