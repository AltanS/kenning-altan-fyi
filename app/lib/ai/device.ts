/**
 * The one place that joins the AI layer to the real browser. Screens import from here and from the contracts.
 *
 * Everything is made at its first use and only once per page: two pack clients would not see each other's downloads,
 * and two model clients would start two workers. Call these in effects and event handlers, never while rendering on
 * the server.
 */
import { detectCapability } from '#app/lib/ai/capability';
import type {
  FeatureGate,
  LanguageModel,
  SecondAnswer,
  SecondRequest,
  Speech,
  Translator,
} from '#app/lib/ai/contracts';
import { ENGINE_TABLE } from '#app/lib/ai/engine-table';
import { createExplainSentence, type ExplainSentence } from '#app/lib/ai/features/explain-sentence';
import { createMoreExamples, type MoreExamples } from '#app/lib/ai/features/more-examples';
import { createOpenTalk, type OpenTalk } from '#app/lib/ai/features/talk';
import { createSecondAnswer } from '#app/lib/ai/features/translate';
import { AI_GATES_MODE, createGate, GATE_FILE } from '#app/lib/ai/gates';
import { HAS_MORE_EXAMPLES, HAS_SECOND_ANSWER, HAS_TALK } from '#app/lib/ai/in-build';
import { createLanguageModel } from '#app/lib/ai/lm/client';
import { createSpeech } from '#app/lib/ai/speech';
import { createBergamotEngine, spawnBergamotWorker } from '#app/lib/ai/translate/bergamot';
import { browserTranslatorEnv, createBrowserEngine } from '#app/lib/ai/translate/browser';
import { createTranslator } from '#app/lib/ai/translate/translator';
import { pairKey } from '#app/lib/lang';
import { browserPacksEnv, createPacks, type DevicePacks } from '#app/lib/packs/client';

function once<Value>(make: () => Value): () => Value {
  let made: { value: Value } | null = null;
  return () => {
    made ??= { value: make() };
    return made.value;
  };
}

export const getPacks: () => DevicePacks = once(() => createPacks(browserPacksEnv()));

// Both addresses are written out, because Vite only builds a worker whose path it can read in the code.
// LiteRT needs a classic worker, see its file. The development server cannot serve one, so tier 'c' needs a build.
const spawnLitert = () => new Worker(new URL('./lm/litert.worker.ts', import.meta.url));
const spawnWllama = () => new Worker(new URL('./lm/wllama.worker.ts', import.meta.url), { type: 'module' });

/** The language model of this device, null on the tiers that have none. It loads nothing. */
export const getLanguageModel: () => Promise<LanguageModel | null> = once(async () => {
  const { tier } = await detectCapability();
  if (tier === 'c') return createLanguageModel({ packs: getPacks(), runtime: 'litert', spawn: spawnLitert });
  if (tier === 'd') return createLanguageModel({ packs: getPacks(), runtime: 'wllama', spawn: spawnWllama });
  return null;
});

export const featureGate: FeatureGate = createGate(GATE_FILE, AI_GATES_MODE);

const noSecondAnswer = async (): Promise<SecondAnswer> => ({ state: 'absent' });

const secondAnswer: () => (request: SecondRequest) => Promise<SecondAnswer> =
  HAS_SECOND_ANSWER ?
    () =>
      createSecondAnswer({
        model: getLanguageModel,
        gate: featureGate,
        choice: async (from, to) => ENGINE_TABLE[(await detectCapability()).tier][pairKey(from, to)] ?? null,
      })
  : () => noSecondAnswer;

export const getTranslator: () => Translator = once(() =>
  createTranslator({
    engines: {
      browser: createBrowserEngine(browserTranslatorEnv()),
      bergamot: createBergamotEngine({
        packs: getPacks(),
        spawn: spawnBergamotWorker,
        mobile: async () => (await detectCapability()).mobile,
      }),
    },
    table: ENGINE_TABLE,
    tier: async () => (await detectCapability()).tier,
    second: secondAnswer(),
  }),
);

/** null in a browser with no speech output. */
export const getSpeech: () => Speech | null = once(() =>
  'speechSynthesis' in globalThis ? createSpeech(speechSynthesis, SpeechSynthesisUtterance) : null,
);

export const getExplainSentence: () => ExplainSentence = once(() =>
  createExplainSentence({ model: getLanguageModel, gate: featureGate }),
);

const noTalk: OpenTalk = async () => null;

const getOpenTalk: () => OpenTalk =
  HAS_TALK ? once(() => createOpenTalk({ model: getLanguageModel, gate: featureGate })) : () => noTalk;

export const openTalk: OpenTalk = (scene) => getOpenTalk()(scene);

const noExamples: MoreExamples = { open: async () => null, examples: async () => ({ state: 'absent' }) };

export const getMoreExamples: () => MoreExamples =
  HAS_MORE_EXAMPLES ? once(() => createMoreExamples({ model: getLanguageModel, gate: featureGate })) : () => noExamples;
