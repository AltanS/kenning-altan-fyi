/**
 * The real browser, as the check page reads it. Call these in effects and event
 * handlers only.
 */
import { detectCapability } from '#app/lib/ai/capability';
import type { Translator } from '#app/lib/ai/contracts';
import { getPacks } from '#app/lib/ai/device';
import { ENGINE_TABLE } from '#app/lib/ai/engine-table';
import { createBergamotEngine, spawnBergamotWorker } from '#app/lib/ai/translate/bergamot';
import { bergamotStatus } from '#app/lib/ai/translate/bergamot-packs';
import { browserTranslatorEnv, createBrowserEngine } from '#app/lib/ai/translate/browser';
import type { SentenceCache } from '#app/lib/ai/translate/run-pieces';
import { createTranslator } from '#app/lib/ai/translate/translator';
import { choosePair, type PairChoice } from './choice';
import { allDirections, type Direction } from './pairs';

export type PairRow = Direction & PairChoice;

/** Asks every direction what it has. Nothing is loaded and nothing is downloaded. */
export async function readPairs(): Promise<PairRow[]> {
  const browser = createBrowserEngine(browserTranslatorEnv());
  const packs = getPacks();
  const hasBrowserApi = 'Translator' in globalThis;
  return Promise.all(
    allDirections().map(async (direction) => {
      const [own, bergamot] = await Promise.all([
        browser.status(direction.from, direction.to),
        bergamotStatus(packs, direction.from, direction.to),
      ]);
      return Object.assign(choosePair({ browser: own, bergamot, hasBrowserApi }), direction);
    }),
  );
}

/** A second run must be measured again, so the test keeps no translation. */
const NO_CACHE: SentenceCache = { get: () => undefined, set: () => undefined };

export interface TestTranslator {
  translator: Translator;
  /** Ends the worker and the browser's translators: a phone needs the memory back. */
  release(): Promise<void>;
}

/** Engines of its own, so what it measures is this run and releasing them takes nothing from another screen. */
export function createTestTranslator({ withBrowser }: { withBrowser: boolean }): TestTranslator {
  const env = browserTranslatorEnv();
  const browser = createBrowserEngine({ ...env, api: withBrowser ? env.api : () => null, cache: NO_CACHE });
  const bergamot = createBergamotEngine({
    packs: getPacks(),
    spawn: spawnBergamotWorker,
    mobile: async () => (await detectCapability()).mobile,
    cache: NO_CACHE,
    // Released at the end of the run, so no listener has to stay on the page.
    onHidden: () => undefined,
  });
  const translator = createTranslator({
    engines: { browser, bergamot },
    table: ENGINE_TABLE,
    tier: async () => (await detectCapability()).tier,
    second: async () => ({ state: 'absent' }),
  });
  return {
    translator,
    release: async () => {
      await Promise.all([browser.release(), bergamot.release()]);
    },
  };
}
