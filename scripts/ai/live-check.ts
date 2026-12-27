/**
 * Asks real providers a few small questions through the adapters of the app, to see that both still speak the same
 * protocol. Run by hand, never in the push gate. It costs far under a cent at each provider, and it stops before a
 * question that could pass LIMIT_USD. The keys come from the environment, and nothing here prints one.
 *
 *   OPENROUTER_API_KEY=... GEMINI_API_KEY=... OPENAI_API_KEY=... MISTRAL_API_KEY=... \
 *     node --import tsx scripts/ai/live-check.ts                 every provider that has a key
 *   node --import tsx scripts/ai/live-check.ts google=gemini-3.8-flash openrouter
 *   node --import tsx scripts/ai/live-check.ts openrouter-messages=anthropic/claude-sonnet-5.6
 *                                                                the adapter for Anthropic, with a key of OpenRouter
 *   node --import tsx scripts/ai/live-check.ts ollama llamacpp   the servers on this computer
 *   node --import tsx scripts/ai/live-check.ts llamacpp=@http://127.0.0.1:8080/v1
 */
import { z } from 'zod';

import { createWireAdapter, type WireAdapter } from '#app/lib/ai/model/adapters/wire';
import { infoOf } from '#app/lib/ai/model/model-info';
import { dialectOf, isLocal, priceForLimit, PROVIDER_IDS, THINKING_ROOM, type AskRequest, type AskResult, type Dialect, type ModelInfo, type ProviderId } from '#app/lib/ai/model/port';
import { bundledModel } from '#app/lib/ai/model/prices';
import { portableSchema, readJson } from '#app/lib/ai/model/schema';
import { BROWSER_SURROUNDINGS, type Surroundings } from '#app/lib/ai/model/surroundings';

const LIMIT_USD = 0.05;

interface Cheap {
  key: string | undefined;
  model: string;
}

const CLOUD: ReadonlyMap<ProviderId, Cheap> = new Map<ProviderId, Cheap>([
  ['openrouter', { key: process.env['OPENROUTER_API_KEY'], model: 'google/gemini-3.8-flash' }],
  ['anthropic', { key: process.env['ANTHROPIC_API_KEY'], model: 'claude-haiku-5-5' }],
  ['openai', { key: process.env['OPENAI_API_KEY'], model: 'gpt-6-luna' }],
  ['google', { key: process.env['GEMINI_API_KEY'] ?? process.env['GOOGLE_API_KEY'], model: 'gemini-3.5-flash-lite' }],
  ['mistral', { key: process.env['MISTRAL_API_KEY'], model: 'mistral-5-flash' }],
]);

interface Row {
  dialect: Dialect;
  cheap: Cheap | undefined;
  /** Whose rows of our bundled list name its models. */
  listedAs: ProviderId;
}

/**
 * OpenRouter answers the protocol of Anthropic too. So that adapter can be tried on real models without a key of
 * Anthropic, and only there: the app asks OpenRouter in chat completions.
 */
const MESSAGES_AT_OPENROUTER: Row = {
  dialect: { ...dialectOf('anthropic'), baseUrl: dialectOf('openrouter').baseUrl, auth: 'bearer', body: { provider: { only: ['anthropic'], data_collection: 'deny' } } },
  cheap: { key: process.env['OPENROUTER_API_KEY'], model: 'anthropic/claude-haiku-5.5' },
  listedAs: 'openrouter',
};

const ROWS: ReadonlyMap<string, Row> = new Map<string, Row>([
  ...PROVIDER_IDS.map((provider) => [provider, { dialect: dialectOf(provider), cheap: CLOUD.get(provider), listedAs: provider }] as const),
  ['openrouter-messages', MESSAGES_AT_OPENROUTER],
]);

const SURROUNDINGS: Surroundings = { ...BROWSER_SURROUNDINGS, isOnline: () => true, permission: () => Promise.resolve('unknown') };

const wordSchema = z.strictObject({ word: z.string(), article: z.enum(['der', 'die', 'das']).nullable(), meanings: z.array(z.string()) });
const JSON_ASK = { name: 'live-check:word', schema: portableSchema(wordSchema) };
const PLAIN = { system: 'You help a learner of German. Answer in one short sentence.', messages: [{ role: 'user', content: 'What does "Regen" mean in English?' }], maxTokens: 120 } satisfies Partial<AskRequest>;
const WORD = { system: 'You help a learner of German.', messages: [{ role: 'user', content: 'The word is "Regen". Give its article and one or two English meanings.' }], maxTokens: 300, json: JSON_ASK } satisfies Partial<AskRequest>;

const QUESTIONS: readonly AskRequest[] = [
  { ...PLAIN, purpose: 'plain, thinking off', thinking: 'off' },
  { ...PLAIN, purpose: 'plain, thinking low', thinking: 'low', maxTokens: 1200 },
  { ...WORD, purpose: 'strict JSON', thinking: 'off' },
  { ...PLAIN, purpose: 'cut at the limit', thinking: 'off', maxTokens: 5, messages: [{ role: 'user', content: 'Write three sentences about rain.' }] },
];
/** Long enough that a model which writes at once and a parser which waits look different. */
const LONG_STREAM: AskRequest = { ...PLAIN, purpose: 'a longer text', thinking: 'off', maxTokens: 400, system: 'You help a learner of German.', messages: [{ role: 'user', content: 'Write ten short German sentences about rain, each on its own line.' }] };

const say = (line: string): void => console.info(line);

function lineOf(result: AskResult): string {
  const { inputTokens, outputTokens, usd, usdFrom } = result.usage;
  const cost = `${inputTokens ?? '?'} in, ${outputTokens ?? '?'} out, ${usd === null ? 'no price' : '$' + usd.toFixed(6)} (${usdFrom})`;
  if (!result.ok) return `PROBLEM ${result.problem}, may have run: ${result.mayHaveRun}, again after ${result.retryAfterMs ?? '-'} ms; ${cost}`;
  const level = result.schemaLevel === null ? '' : `, asked as ${result.schemaLevel}, fits: ${readJson(wordSchema, result.text) !== null}`;
  return `ok, ${result.finish}${level}; first ${Math.round(result.ms.first)} ms, all ${Math.round(result.ms.total)} ms; ${cost}; ${JSON.stringify(result.text.slice(0, 160))}`;
}

/** Counts what each question can cost at most, and refuses the one that could pass the limit. */
function createPurse(info: ModelInfo): (request: AskRequest) => boolean {
  const price = priceForLimit(info);
  let worst = 0;
  return ({ maxTokens }) => {
    worst += 1000 * price.prompt + (maxTokens + THINKING_ROOM) * price.completion;
    return worst <= LIMIT_USD;
  };
}

let eventsOfAnswer = 0;

/** fetch, and it counts the events of each answer as they arrive. */
const sendAndCount: typeof fetch = async (input, init) => {
  const response = await fetch(input, init);
  eventsOfAnswer = 0;
  const decoder = new TextDecoder();
  const counted = response.body?.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        eventsOfAnswer += decoder.decode(chunk, { stream: true }).split('data:').length - 1;
        controller.enqueue(chunk);
      },
    }),
  );
  return new Response(counted ?? null, { status: response.status, headers: response.headers });
};

async function askAll(adapter: WireAdapter, info: ModelInfo): Promise<void> {
  const mayPay = createPurse(info);
  for (const request of QUESTIONS) {
    if (!mayPay(request)) return say(`  ${request.purpose}: not asked, it could pass ${LIMIT_USD} dollars`);
    say(`  ${request.purpose}: ${lineOf(await adapter.ask({ info, request }))}`);
  }
  for (const request of [QUESTIONS[0], QUESTIONS[2], LONG_STREAM]) {
    if (request === undefined || !mayPay(request)) return say('  stream: not asked, the limit');
    const pieces: string[] = [];
    const result = await adapter.ask({ info, request: { ...request, onDelta: (words) => pieces.push(words) } });
    say(`  stream of "${request.purpose}": ${pieces.length} pieces out of ${eventsOfAnswer} events, the same text: ${result.ok && pieces.join('').includes(result.text)}; ${lineOf(result)}`);
  }
  const unknown = await adapter.ask({ info: { ...info, id: 'no-such-model-0' }, request: { ...PLAIN, purpose: 'unknown model', thinking: 'off' } });
  say('  an unknown model: ' + lineOf(unknown));
}

/** As the app puts it together. */
function infoFor(id: string, { models, row }: { models: readonly ModelInfo[]; row: Row }): ModelInfo {
  const { dialect, listedAs: provider } = row;
  return infoOf({ id, dialect, place: dialect.place, listed: models.find((one) => one.id === id) ?? null, bundled: bundledModel({ provider, id }), probe: null });
}

async function checkRow(name: string, wish: string | undefined): Promise<void> {
  const row = ROWS.get(name);
  if (row === undefined) throw new Error('No provider is called ' + name);
  const { dialect, cheap } = row;
  const [model, address] = (wish ?? '').split('@');
  const baseUrl = address ?? dialect.baseUrl;
  say(`\n${name} ${baseUrl ?? ''}`);
  if (baseUrl === null) return say('  no address');
  if (cheap !== undefined && !cheap.key) return say('  no key in the environment');
  const adapter = createWireAdapter({ send: sendAndCount, dialect, place: dialect.place, baseUrl, readKey: () => cheap?.key ?? null, surroundings: SURROUNDINGS });

  const check = await adapter.check();
  if (!check.ok) return say('  the list of models: PROBLEM ' + check.problem);
  say(`  the list of models: ${check.models.length}, for example ${check.models.slice(0, 3).map((one) => one.id).join(', ')}`);
  if (check.account !== null) say(`  the account: a limit ${check.account.limitUsd === null ? 'is not set' : 'is set'}, an end ${check.account.endsAt === null ? 'is not set' : 'is set'}`);
  const chosen = model || cheap?.model || check.models[0]?.id;
  if (chosen === undefined) return say('  no model');
  const info = infoFor(chosen, { models: check.models, row });
  say(`  ${info.id}: ${JSON.stringify(info.caps)}, price from ${info.priceFrom}`);
  await askAll(adapter, info);
  if (isLocal(dialect.place)) return;
  const stranger = createWireAdapter({ send: fetch, dialect, place: dialect.place, baseUrl, readKey: () => 'not-a-key', surroundings: SURROUNDINGS });
  const [list, answer] = [await stranger.check(), await stranger.ask({ info, request: { ...PLAIN, purpose: 'bad key', thinking: 'off' } })];
  say(`  a bad key: the list says ${list.ok ? 'nothing, it is open' : list.problem}, a question says ${answer.ok ? 'NOTHING' : answer.problem}`);
}

const wishes = process.argv.slice(2);
const wanted = wishes.length === 0 ? [...CLOUD.keys(), 'openrouter-messages'] : wishes;
for (const wish of wanted) {
  const [name = '', ...rest] = wish.split('=');
  await checkRow(name, rest.length === 0 ? undefined : rest.join('='));
}
