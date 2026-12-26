/**
 * What the screens call (design 6.5). It picks an engine from the table and from what is on the device.
 * One engine does one whole text: two engines in one text would mix two styles.
 */
import type {
  DeviceTier,
  EngineChoice,
  EngineStatus,
  EngineTable,
  SecondAnswer,
  SecondRequest,
  TranslationEngine,
  TranslationEngineId,
  TranslationResult,
  Translator,
} from '#app/lib/ai/contracts';
import { pairKey, type Lang, type PairKey } from '#app/lib/lang';
import { EngineError } from './engine-error';

export interface TranslatorDeps {
  engines: { browser: TranslationEngine; bergamot: TranslationEngine };
  table: EngineTable;
  tier: () => Promise<DeviceTier>;
  second: (request: SecondRequest) => Promise<SecondAnswer>;
}

/** No engine is ready. The screen shows what is missing and offers prepare(). */
export class TranslatorNotReady extends Error {
  readonly status: EngineStatus;

  constructor(status: EngineStatus) {
    super('No translation engine is ready');
    this.name = 'TranslatorNotReady';
    this.status = status;
  }
}

interface EngineAnswer {
  id: TranslationEngineId;
  status: EngineStatus;
}

/** A ready engine wins. Else the browser engine when it can be prepared, else Bergamot. */
function bestStatus(answers: EngineAnswer[]): EngineStatus {
  const ready = answers.find((answer) => answer.status.state === 'ready');
  const browser = answers.find((answer) => answer.id === 'browser' && answer.status.state !== 'unavailable');
  const bergamot = answers.find((answer) => answer.id === 'bergamot');
  return (ready ?? browser ?? bergamot)?.status ?? { state: 'unavailable' };
}

/** A missing tap is for the screen to solve. Every other failure of the browser engine goes on with ours. */
async function orElse(
  preparing: Promise<void>,
  fallback: () => Promise<void>,
  signal: AbortSignal | undefined,
): Promise<void> {
  try {
    await preparing;
  } catch (error) {
    signal?.throwIfAborted();
    if (error instanceof EngineError && error.reason === 'needs-tap') throw error;
    await fallback();
  }
}

export function createTranslator(deps: TranslatorDeps): Translator {
  /** Whether the browser engine could be used at the last look. prepare() cannot wait to find out. */
  const browserUnavailable = new Set<PairKey>();

  function engineFor(id: TranslationEngineId): TranslationEngine {
    if (id === 'browser') return deps.engines.browser;
    if (id === 'bergamot') return deps.engines.bergamot;
    throw new Error(`No translation engine "${id}"`);
  }

  async function choiceFor(from: Lang, to: Lang): Promise<EngineChoice> {
    const choice = deps.table[await deps.tier()][pairKey(from, to)];
    if (choice === undefined) throw new Error(`No engine for ${from} to ${to}`);
    return choice;
  }

  async function ask(id: TranslationEngineId, from: Lang, to: Lang): Promise<EngineAnswer> {
    const found = await engineFor(id).status(from, to);
    if (id !== 'browser') return { id, status: found };
    if (found.state === 'unavailable') browserUnavailable.add(pairKey(from, to));
    if (found.state !== 'unavailable') browserUnavailable.delete(pairKey(from, to));
    return { id, status: found };
  }

  async function status(from: Lang, to: Lang): Promise<EngineStatus> {
    if (from === to) return { state: 'ready' };
    const { first } = await choiceFor(from, to);
    return bestStatus(await Promise.all(first.map((id) => ask(id, from, to))));
  }

  return {
    status,
    // Not async: the browser engine must be reached inside the tap, before any await.
    prepare(from, to, opts) {
      if (from === to) return Promise.resolve();
      const { browser, bergamot } = deps.engines;
      if (browserUnavailable.has(pairKey(from, to))) return bergamot.prepare(from, to, opts);
      return orElse(browser.prepare(from, to, opts), () => bergamot.prepare(from, to, opts), opts?.signal);
    },
    async translate(request): Promise<TranslationResult> {
      const { text, from, to, signal } = request;
      if (from === to) {
        return { text, engine: 'browser', role: 'first', weak: false, pivot: null, registerUnknown: false, ms: 0 };
      }
      const choice = await choiceFor(from, to);
      const answers: EngineAnswer[] = [];
      const failures: Error[] = [];
      for (const id of choice.first) {
        const answer = await ask(id, from, to);
        signal?.throwIfAborted();
        answers.push(answer);
        if (answer.status.state !== 'ready') continue;
        try {
          const result = await engineFor(id).translate(request);
          return { ...result, role: 'first', weak: choice.weak.includes(id) };
        } catch (error) {
          signal?.throwIfAborted();
          failures.push(error instanceof Error ? error : new Error(String(error)));
        }
      }
      const failure = failures.at(-1);
      if (failure !== undefined) throw failure;
      throw new TranslatorNotReady(bestStatus(answers));
    },
    async second(request) {
      if (request.from === request.to) return { state: 'absent' };
      return deps.second(request);
    },
  };
}
