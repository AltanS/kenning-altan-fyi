/**
 * The tutor bench on the models behind the endpoint. The same talk code and items as the device run.
 *
 *   node --env-file=<.env> --import tsx scripts/tutor-bench/run.ts --out <folder> --set single|talks|other
 *     [--model id ...] [--way A B] [--lines n] [--width n] [--budget dollars]
 *
 * The key is read from OPENROUTER_API_KEY. A stopped run goes on, and a failed model is named at the end.
 */
import { resolve } from 'node:path';
import { z } from 'zod';

import { must, one, parseFlags } from '../ai-gates/args';
import { WAYS, type Way } from './ways';
import { createEndpointModel, openLedger, type EndpointModel } from './endpoint';
import { LEARNER_MODEL } from './learner';
import { CLOUD_MODELS } from './models';
import { nodeAsk, runSet } from './run-set';

const flags = parseFlags(process.argv.slice(2), ['out', 'set', 'model', 'way', 'lines', 'width', 'budget']);
const out = resolve(must(flags, 'out'));
const set = z.enum(['single', 'talks', 'other']).parse(must(flags, 'set'));
const lines = z.coerce.number().int().positive().optional().parse(one(flags, 'lines'));
const width = z.coerce.number().int().positive().default(8).parse(one(flags, 'width'));
const budget = z.coerce.number().positive().default(58).parse(one(flags, 'budget'));
const wanted = flags.get('model');
const ways: Way[] = z.array(z.enum(WAYS)).parse(flags.get('way') ?? ['A', 'B']);
const models = CLOUD_MODELS.filter((model) => wanted === undefined || wanted.includes(model.id));

const ledger = openLedger(out, budget);
const learnerModel = createEndpointModel({ model: { id: LEARNER_MODEL, thinking: 'low' }, dir: out, ledger });

async function runCondition(model: EndpointModel, way: Way): Promise<void> {
  const endpoint = createEndpointModel({ model, dir: out, ledger });
  const who = { model: model.id, way };
  const asker = () => nodeAsk(endpoint, way);
  const { made, failed } = await runSet({ out, set, lines, who, asker, learnerModel, width });
  console.log(`${model.id} ${way} ${set}: ${made} made, ${failed} failed, ${ledger.spent().toFixed(2)} dollars`);
}

await Promise.all(models.flatMap((model) => ways.map((way) => runCondition(model, way))));
