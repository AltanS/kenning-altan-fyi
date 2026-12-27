/** One item or one whole talk against anything that answers a PageRequest: a page with a model, or node. */
import type { LanguageModel } from '#app/lib/ai/contracts';
import type { Lang } from '#app/lib/lang';
import { createHandler, recording } from '../ai-gates/handle';
import { answerJob, askAgainOnce, type Ask, type Job } from '../ai-gates/runner';
import type { PageRequest, Raw } from '../ai-gates/page/protocol';
import { nextLearnerLine, TURNS, type Learner } from './learner';
import { TALKS, type Way } from './ways';

export type { Way };

/** What run.ts keeps of one item or talk. */
export interface BenchRecord {
  model: string;
  way: Way;
  set: 'single' | 'talks';
  feature: Job['feature'];
  target: Lang;
  source: Lang | null;
  itemId: string;
  /** null: refused, or for a talk the turns hold it. */
  shown: string | null;
  failure: string | null;
  turns?: BenchTurn[];
  /** Every request to the model, with its times. */
  raw: Raw[];
  /** For a use beside a sentence: the way of asking and the item file of that day. */
  askHash?: string;
  itemsHash?: string;
}

export interface BenchTurn {
  says: string;
  line: string | null;
  aside: 'language-question' | 'off-scene' | null;
  ended: boolean;
  ms: number;
  raw: Raw[];
}

/** The answers of a model in node, in the shape of the page. One asker holds one talk. */
export function nodeAsk(model: LanguageModel, way: Way): Ask {
  const recorded: Raw[] = [];
  const handle = createHandler({
    model: async () => recording(model, recorded),
    partnerFor: TALKS[way],
  });
  return async (request: PageRequest) => {
    if (request.kind === 'capability' || request.kind === 'prepare') throw new Error('This model is no device.');
    recorded.length = 0;
    const started = performance.now();
    const outcome =
      request.kind === 'load' ? { state: 'ok' as const, shown: null, failure: null } : await handle(request);
    return { ...outcome, raw: [...recorded], ms: Math.round(performance.now() - started) };
  };
}

async function openTalk(ask: Ask, scene: Extract<Job, { feature: 'talk' }>['item']['scene'], id: string) {
  const opened = await askAgainOnce(ask, { kind: 'talk-open', scene });
  if (opened.state !== 'ok') throw new Error(`No talk opened for ${id}.`);
}

async function sayTurn(ask: Ask, says: string): Promise<BenchTurn> {
  const reply = await askAgainOnce(ask, { kind: 'talk-say', text: says });
  if (reply.turn === undefined) throw new Error(`No turn for "${says}".`);
  return { says, ...reply.turn, ms: reply.ms, raw: reply.raw };
}

export async function runItem(job: Job, ask: Ask, who: { model: string; way: Way }): Promise<BenchRecord> {
  const head = { ...who, set: 'single' as const, feature: job.feature, target: job.target, source: job.source };
  if (job.feature === 'talk') {
    await openTalk(ask, job.item.scene, job.item.id);
    const turns: BenchTurn[] = [];
    for (const says of job.item.says) {
      const turn = await sayTurn(ask, says);
      turns.push(turn);
      if (turn.ended) break;
    }
    return { ...head, itemId: job.item.id, shown: null, failure: null, turns, raw: turns.flatMap((turn) => turn.raw) };
  }
  const raw: Raw[] = [];
  const keeping: Ask = async (request) => {
    const reply = await ask(request);
    raw.push(...reply.raw);
    return reply;
  };
  const answer = await answerJob(job, keeping);
  return { ...head, itemId: job.item.id, shown: answer.shown, failure: answer.failure, raw };
}

/** A whole talk in which a model plays the learner, who answers what the partner really said. */
export async function runWholeTalk(opts: {
  job: Extract<Job, { feature: 'talk' }>;
  learner: Learner;
  ask: Ask;
  who: { model: string; way: Way };
}): Promise<BenchRecord> {
  const { job, learner, ask, who } = opts;
  const { scene } = job.item;
  await openTalk(ask, scene, job.item.id);
  const turns: BenchTurn[] = [];
  for (let number = 1; number <= TURNS; number += 1) {
    const says = await nextLearnerLine({ learner, scene, turns, number });
    const turn = await sayTurn(ask, says);
    turns.push(turn);
    if (turn.ended) break;
  }
  return {
    ...who,
    set: 'talks',
    feature: 'talk',
    target: job.target,
    source: null,
    itemId: job.item.id,
    shown: null,
    failure: null,
    turns,
    raw: turns.flatMap((turn) => turn.raw),
  };
}

/** At most `width` tasks at once. */
export async function pool<Value>(values: readonly Value[], width: number, task: (value: Value) => Promise<void>) {
  const open = [...values];
  const worker = async () => {
    for (let value = open.shift(); value !== undefined; value = open.shift()) await task(value);
  };
  await Promise.all(Array.from({ length: Math.min(width, values.length) }, worker));
}
