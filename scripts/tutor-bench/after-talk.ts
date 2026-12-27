/**
 * The two moves that follow what a learner wrote, on the models behind the endpoint: another way to say a line, and
 * "could mine be right too?". The code of the app asks, checks and refuses. A run that stopped goes on.
 *
 *   node --import tsx scripts/tutor-bench/after-talk.ts --out <folder> [--model id ...] [--width n] [--budget dollars]
 *     [--thinking off]
 *
 * --thinking tries another value than the row of the ask table. Its results count when the table gets that value.
 * The key is read from OPENROUTER_API_KEY.
 */
import { resolve } from 'node:path';
import { z } from 'zod';

import type { ModelPort } from '#app/lib/ai/model/port';
import { ASK_TABLE, rowOf, type AskStyle } from '#app/lib/ai/tutor/ask-table';
import type { LearnerCard, TutorModel } from '#app/lib/ai/tutor/contracts';
import { lookAgain } from '#app/lib/ai/tutor/talk/look-again';
import { suggest } from '#app/lib/ai/tutor/talk/suggest';
import { LANGS, type Lang } from '#app/lib/lang';
import { must, one, parseFlags } from '../ai-gates/args';
import { hashOfStyle } from '../ai-gates/hash';
import { openAfterRecords, type AfterRecord } from './after-records';
import { pool } from './drive';
import { openLedger, type EndpointModel } from './endpoint';
import { createEndpointPort, tutorModelOf } from './endpoint-port';
import { explainInOf, learnerLinesHash, pairsOf, readLearnerLines, talksOf } from './learner-lines';
import { CLOUD_MODELS } from './models';

const LEVEL = 'A2';
/** The line of the learner card about the exercise, for one where every right sentence counts. */
const TASK = 'Exercise: say it in one sentence of your own.';
const MAX_FAILED = 3;

const flags = parseFlags(process.argv.slice(2), ['out', 'model', 'width', 'budget', 'thinking']);
const out = resolve(must(flags, 'out'));
const width = z.coerce.number().int().positive().default(6).parse(one(flags, 'width'));
const budget = z.coerce.number().positive().default(8).parse(one(flags, 'budget'));
const wanted = flags.get('model');
const thinking = z.enum(['off', 'low', 'medium']).optional().parse(one(flags, 'thinking'));
const ledger = openLedger(out, budget);

interface Asked {
  name: Pick<AfterRecord, 'move' | 'lang' | 'id' | 'askHash' | 'itemsHash'>;
  make: () => Promise<AfterRecord>;
}

type Head = Pick<AfterRecord, 'model' | 'lang' | 'askHash' | 'itemsHash'>;

function styleFor(move: AfterRecord['move'], { ref, cls }: TutorModel): AskStyle {
  const style: AskStyle = { ...ASK_TABLE[move][cls], ...rowOf(ref.model, 'cloud').asks?.[move] };
  return { ...style, thinking: thinking ?? style.thinking };
}

const headOf = (model: TutorModel, lang: Lang, move: AfterRecord['move']): Head => ({
  model: model.ref.model,
  lang,
  askHash: hashOfStyle({ move, style: styleFor(move, model) }),
  itemsHash: learnerLinesHash(lang),
});

function suggestJobs({ port, model, lang }: { port: ModelPort; model: TutorModel; lang: Lang }): Asked[] {
  const head = headOf(model, lang, 'corrections');
  return talksOf(readLearnerLines(lang)).map(({ id, lines }) => ({
    name: { ...head, move: 'corrections', id },
    make: async () => {
      const answer = await suggest({ port, model, lang, explainIn: explainInOf(lang), level: LEVEL, lines });
      const failure = answer.state === 'refused' ? answer.failure : null;
      if (answer.state === 'problem' && answer.problem !== 'unreadable' && answer.problem !== 'cut-off') throw new Error(answer.problem);
      const shown = answer.state === 'ok' ? answer.value.map(({ said, better, note }) => ({ said, better, note })) : [];
      return { ...head, move: 'corrections', id, state: answer.state, failure, shown };
    },
  }));
}

function lookJobs({ port, model, lang }: { port: ModelPort; model: TutorModel; lang: Lang }): Asked[] {
  const head = headOf(model, lang, 'second-look');
  const card: LearnerCard = { lang, explainIn: explainInOf(lang), level: LEVEL, lines: [{ kind: 'anchor', text: TASK, weight: 100 }] };
  return pairsOf(readLearnerLines(lang)).map(({ id, typed, right }) => ({
    name: { ...head, move: 'second-look', id },
    make: async () => {
      const anchor = { kind: 'miss' as const, lang, itemKey: id, exerciseId: id, typed, right, errorTag: null };
      const answer = await lookAgain({ port, model, card, anchor });
      if (answer.state === 'problem' && answer.problem !== 'unreadable' && answer.problem !== 'cut-off') throw new Error(answer.problem);
      const failure = answer.state === 'refused' ? answer.failure : null;
      return { ...head, move: 'second-look', id, typed, right, state: answer.state, failure, shown: answer.state === 'ok' ? answer.value : null };
    },
  }));
}

async function runModel(endpoint: EndpointModel): Promise<void> {
  const model = tutorModelOf(endpoint);
  const port = createEndpointPort({ model: endpoint, dir: out, ledger, thinking });
  const records = openAfterRecords(out, endpoint.id);
  const jobs = LANGS.flatMap((lang) => {
    const asked = { port, model, lang };
    return suggestJobs(asked).concat(lookJobs(asked));
  }).filter(({ name }) => !records.has(name));
  let failed = 0;
  await pool(jobs, width, async ({ name, make }) => {
    // A model that does not work is dropped, and does not cost a call for every item.
    if (failed >= MAX_FAILED) return;
    try {
      records.add(await make());
    } catch (error) {
      failed += 1;
      console.error(`${endpoint.id} ${name.move} ${name.lang} ${name.id}: ${error instanceof Error ? error.message : String(error)}`);
    }
  });
  console.log(`${endpoint.id}: ${jobs.length} asked, ${failed} failed, ${ledger.spent().toFixed(2)} dollars`);
}

await Promise.all(CLOUD_MODELS.filter(({ id }) => wanted === undefined || wanted.includes(id)).map(runModel));
