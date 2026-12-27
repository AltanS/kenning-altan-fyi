/**
 * Turns the judged runs of the bench into the test results that the app shows. The results of other runs stay.
 *
 *   node --import tsx scripts/tutor-bench/results.ts [--talks <folder of run.ts>] [--after <folder of after-talk.ts>]
 *     [--page <folder of run.ts --set other>]
 *
 * A run counts when the ask table asks its model in that way today. A line that both judges read is a sample, and the
 * counts are the mean of the two. Lines that a guard of today would stop are left out: no learner sees them. A use beside
 * a sentence is counted over the three other languages together. The printed table has a line for each of them too.
 */
import { resolve } from 'node:path';

import type { TalkLine } from '#app/lib/ai/contracts';
import { isWithinLimits, type AskStyle, type TestResult } from '#app/lib/ai/tutor/ask-table';
import { knownInScene, plainFailure } from '#app/lib/ai/tutor/talk/plain';
import { one, parseFlags } from '../ai-gates/args';
import { hashOfStyle, itemsHash } from '../ai-gates/hash';
import { MOVE_OF } from '../ai-gates/items';
import type { Lang } from '#app/lib/lang';
import { keepResults } from '../ai-gates/results-file';
import { readAfterRecords, type AfterRecord } from './after-records';
import { readAfterVerdicts, textsOf } from './after-verdicts';
import type { BenchRecord, Way } from './drive';
import { singleTalkJobs, wholeTalkJobs, type TalkJob } from './jobs';
import { keyedAs, readLearnerLines } from './learner-lines';
import { familyOf, placeOf, styleOfModel } from './models';
import { pageAnswers } from './page-texts';
import { allRecords, recordKey } from './records';
import { JUDGES, judgedPath, readVerdicts } from './verdicts';

type Mark = 'fine' | 'odd' | 'wrong';

/** One text and the mark of each judge. */
interface Sample {
  result: Omit<TestResult, 'samples' | 'wrong' | 'misfit'>;
  marks: Mark[];
  /** Beside a sentence: the other language, for the printed table. */
  pair?: Lang | null;
}

function headOf(
  opts: Pick<TestResult, 'move' | 'lang' | 'askHash' | 'itemsHash'> & { model: string },
): Sample['result'] {
  const { model, ...rest } = opts;
  return {
    family: familyOf(model),
    modelId: model,
    via: placeOf(model) === 'cloud' ? 'bench' : 'device',
    ...rest,
    source: null,
    judges: JUDGES,
    readBy: '',
    readAt: '',
  };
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
      new Map(
        judged.map((turn): [number, Mark] => [turn, flagged.find((flag) => flag.turn === turn)?.verdict ?? 'fine']),
      ),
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
    const input = {
      move: 'talk-scene' as const,
      lang: row.target,
      known: knownInScene(talk),
      guards: style.guards,
      text: line,
      heard,
    };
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
    const result = headOf({
      model: row.model,
      move: 'talk-scene',
      lang: row.target,
      askHash,
      itemsHash: itemsHash('talk', row.target),
    });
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
const worst = (marks: readonly Mark[]): Mark =>
  marks.reduce((a, b) => (MARKS.indexOf(b) > MARKS.indexOf(a) ? b : a), 'fine');

function afterSamples(dir: string): Sample[] {
  const verdicts = JUDGES.map(
    (judge) => new Map(readAfterVerdicts(dir, judge).map((verdict) => [verdict.ref, verdict.flagged])),
  );
  return readAfterRecords(dir).flatMap((record) => {
    const { model, move, lang, askHash } = record;
    const keyed = keyMarks(record);
    const result = headOf({ model, move, lang, askHash, itemsHash: record.itemsHash });
    return textsOf(record).flatMap(({ ref }, at) => {
      const given = verdicts.map((byRef) => byRef.get(ref)).filter((flagged) => flagged !== undefined);
      if (given.length < JUDGES.length) return [];
      return [
        {
          result,
          marks: given.map((flagged) => worst([keyed[at] ?? 'fine', ...flagged.map(({ verdict }) => verdict)])),
        },
      ];
    });
  });
}

// ───────────────────────── beside a sentence ─────────────────────────

function pageSamples(dir: string): Sample[] {
  const verdicts = JUDGES.map(
    (judge) =>
      new Map(
        readVerdicts(judgedPath(dir, 'other', judge)).map(({ ref, flagged }) => [ref, flagged[0]?.verdict ?? 'fine']),
      ),
  );
  return pageAnswers(dir).flatMap(({ job, record, askHash, itemsHash: items, texts }) => {
    const result = headOf({
      model: record.model,
      move: MOVE_OF[job.feature],
      lang: job.target,
      askHash,
      itemsHash: items,
    });
    return texts.flatMap(({ ref }) => {
      const marks = verdicts.map((byRef) => byRef.get(ref)).filter((mark) => mark !== undefined);
      return marks.length < JUDGES.length ? [] : [{ result, marks, pair: job.source }];
    });
  });
}

// ───────────────────────── counting ─────────────────────────

/** The samples of one group become one result. */
function counted(
  samples: readonly Sample[],
  groupOf: (sample: Sample) => string,
): { key: string; result: TestResult }[] {
  const groups = new Map<string, Sample[]>();
  for (const sample of samples) groups.set(groupOf(sample), [...(groups.get(groupOf(sample)) ?? []), sample]);
  return [...groups].flatMap(([key, group]) => {
    const [first] = group;
    if (first === undefined) return [];
    const mean = (mark: Mark): number =>
      Math.round(group.flatMap(({ marks }) => marks).filter((given) => given === mark).length / JUDGES.length);
    return [{ key, result: { ...first.result, samples: group.length, wrong: mean('wrong'), misfit: mean('odd') } }];
  });
}

const ofModel = ({ result: { modelId, move, lang } }: Sample): string => [move, modelId, lang, 'all'].join('\t');
const ofPair = (sample: Sample): string =>
  sample.pair === undefined || sample.pair === null ? ofModel(sample) : ofModel(sample).replace(/all$/u, sample.pair);

const flags = parseFlags(process.argv.slice(2), ['talks', 'after', 'page']);
const samplesOf = (name: string, read: (dir: string) => Sample[]): Sample[] => {
  const dir = one(flags, name);
  return dir === undefined ? [] : read(resolve(dir));
};
const samples = [
  ...samplesOf('talks', talkSamples),
  ...samplesOf('after', afterSamples),
  ...samplesOf('page', pageSamples),
];
if (samples.length === 0) throw new Error('Nothing is judged there. Give --talks, --after or --page.');
const results = counted(samples, ofModel);
keepResults(results.map(({ result }) => result));
const table = new Map([...results, ...counted(samples, ofPair)].map(({ key, result }) => [key, result]));
for (const [key, { samples: count, wrong, misfit }] of [...table].toSorted(([a], [b]) => (a < b ? -1 : 1))) {
  console.log(
    [key, count, wrong, misfit, isWithinLimits({ samples: count, wrong, misfit }) ? 'within' : 'over'].join('\t'),
  );
}
