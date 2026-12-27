/**
 * The one place that joins the AI layer to the real browser. Screens import from here and from the contracts.
 *
 * Everything is made at its first use and only once per page: two pack clients would not see each other's downloads,
 * and two model clients would start two workers. Call these in effects and event handlers, never while rendering on
 * the server.
 */
import { detectCapability } from '#app/lib/ai/capability';
import type { Speech, Translator } from '#app/lib/ai/contracts';
import { ENGINE_TABLE } from '#app/lib/ai/engine-table';
import { createDeviceEngine, type DeviceEngine } from '#app/lib/ai/lm/client';
import { createSpeech } from '#app/lib/ai/speech';
import { createBergamotEngine, spawnBergamotWorker } from '#app/lib/ai/translate/bergamot';
import { browserTranslatorEnv, createBrowserEngine } from '#app/lib/ai/translate/browser';
import { createTranslator } from '#app/lib/ai/translate/translator';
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

/**
 * Every model file of this device, one of them in memory. It loads nothing by itself. The tutor and the course maker do
 * not ask it: they ask the ModelPort, where the learner has chosen the file.
 */
export const getDeviceEngine: () => DeviceEngine = once(() =>
  createDeviceEngine({ packs: getPacks(), spawn: { litert: spawnLitert, wllama: spawnWllama } }),
);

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
  }),
);

/** null in a browser with no speech output. */
export const getSpeech: () => Speech | null = once(() =>
  'speechSynthesis' in globalThis ? createSpeech(speechSynthesis, SpeechSynthesisUtterance) : null,
);
