/** The page of the gate run: the app's own model modules behind one function that run.ts calls. */
import { detectCapability } from '#app/lib/ai/capability';
import type { FeatureGate, LanguageModel, SentenceNote } from '#app/lib/ai/contracts';
import { getLanguageModel, getPacks } from '#app/lib/ai/device';
import { createExplainSentence } from '#app/lib/ai/features/explain-sentence';
import type { FeatureAnswer } from '#app/lib/ai/features/feature';
import { createMoreExamples } from '#app/lib/ai/features/more-examples';
import { createOpenTalk, type TalkScene, type TalkSession } from '#app/lib/ai/features/talk';
import { createSecondAnswer } from '#app/lib/ai/features/translate';
import { MODEL_PACKS } from '#app/lib/ai/lm/client';
import { replySchema, requestSchema, type PageReply, type Raw } from './protocol';

const recorded: Raw[] = [];

/** The same model, with every raw answer written down before a guard reads it. */
async function recordingModel(): Promise<LanguageModel | null> {
  const model = await getLanguageModel();
  if (model === null) return null;
  return {
    modelId: model.modelId,
    runtime: model.runtime,
    status: () => model.status(),
    load: (opts) => model.load(opts),
    unload: () => model.unload(),
    async generate(request) {
      const started = performance.now();
      const result = await model.generate(request);
      const ms = Math.round(performance.now() - started);
      recorded.push({ text: result.text, finish: result.finish, ms, tokens: result.stats.tokens });
      return result;
    },
  };
}

/** Every answer is shown to the blind reader, so no entry of the gate file decides anything here. */
const unread: FeatureGate = { decide: () => 'unread' };
const deps = { model: recordingModel, gate: unread };
const explain = createExplainSentence(deps);
const examples = createMoreExamples(deps);
const openTalk = createOpenTalk(deps);
const second = createSecondAnswer({
  ...deps,
  choice: async () => ({ first: ['bergamot'], second: 'model', weak: [] }),
});
let talk: TalkSession | null = null;

type Outcome = Pick<PageReply, 'state' | 'shown' | 'failure' | 'modelId' | 'tier' | 'turn'>;

const plain = (state: Outcome['state']): Outcome => ({ state, shown: null, failure: null });

function fromNotes(answer: FeatureAnswer<SentenceNote[]>, render: (note: SentenceNote) => string): Outcome {
  if (answer.state === 'refused') return { ...plain('refused'), failure: answer.failure };
  if (answer.state !== 'ok') return plain(answer.state);
  return { ...plain('ok'), shown: answer.value.map(render).join('\n') };
}

async function requireModel(): Promise<LanguageModel> {
  const model = await getLanguageModel();
  if (model === null) throw new Error('This browser has no model: the tier is not c or d.');
  return model;
}

async function loadModel(): Promise<Outcome> {
  const model = await requireModel();
  await model.load();
  return { ...plain('ok'), modelId: model.modelId };
}

async function prepare(): Promise<Outcome> {
  const { runtime } = await requireModel();
  const names = MODEL_PACKS[runtime];
  for (const id of [names.engine, names.model]) {
    let shown = -1;
    await getPacks().download(id, {
      onProgress: (received, total) => {
        const percent = Math.floor((received / total) * 100);
        if (percent === shown) return;
        shown = percent;
        console.log(`download ${id} ${percent}%`);
      },
    });
  }
  return loadModel();
}

async function talkSay(text: string): Promise<Outcome> {
  if (talk === null) throw new Error('No talk is open.');
  const reply = await talk.say(text);
  if (reply.state !== 'ok') return plain(reply.state);
  return { ...plain('ok'), turn: reply.turn };
}

async function handle(input: string): Promise<Outcome> {
  const request = requestSchema.parse(JSON.parse(input));
  switch (request.kind) {
    case 'capability':
      return { ...plain('ok'), tier: (await detectCapability()).tier };
    case 'prepare':
      return prepare();
    case 'load':
      return loadModel();
    case 'sentence':
      return fromNotes(await explain.parts(request), (note) => `${note.words.join(' ... ')} = ${note.text}`);
    case 'examples': {
      const phrase = { text: request.phrase, meaning: request.meaning, pattern: new RegExp(request.pattern, 'iu') };
      const answer = await examples.examples({ lang: request.lang, phrase, own: request.own });
      return fromNotes(answer, (note) => note.text);
    }
    case 'translate': {
      const answer = await second({ text: request.text, from: request.from, to: request.to, first: '' });
      if (answer.state === 'ok') return { ...plain('ok'), shown: answer.result.text };
      if (answer.state === 'refused') return { ...plain('refused'), failure: answer.failure };
      // 'same' cannot happen with an empty first answer.
      return plain('absent');
    }
    case 'talk-open': {
      const { address, ...card } = request.scene;
      const scene: TalkScene = { ...card, partner: { address }, goals: [] };
      talk = await openTalk(scene);
      if (talk === null) return plain('absent');
      const ready = await talk.prepare();
      return plain(ready === 'ready' ? 'ok' : ready);
    }
    case 'talk-say':
      return talkSay(request.text);
  }
}

async function call(input: string): Promise<string> {
  recorded.length = 0;
  const started = performance.now();
  const outcome = await handle(input);
  return JSON.stringify(replySchema.parse({ ...outcome, raw: recorded, ms: Math.round(performance.now() - started) }));
}

Object.assign(window, { gateCall: call });
document.title = 'ready';
