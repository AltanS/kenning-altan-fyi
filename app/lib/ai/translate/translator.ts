/**
 * What the screens call (design 6.5). It picks an engine from the table and from what is on the device.
 * One engine does one whole text: two engines in one text would mix two styles.
 */
import type {
  DeviceTier,
  EngineChoice,
  EngineOffer,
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

function needsTap(error: Error): boolean {
  return error instanceof EngineError && error.reason === 'needs-tap';
}

/** What it takes to get an engine that was passed over. None for one that is on its way or cannot work here. */
function offerFor({ id, status }: EngineAnswer): EngineOffer | undefined {
  if (status.state !== 'needs-download' && status.state !== 'failed') return undefined;
  const offer: EngineOffer = { engine: id, needs: 'download' };
  return status.bytes === undefined ? offer : { ...offer, bytes: status.bytes };
}

interface Fallback {
  run: () => Promise<void>;
  /** Whether ours translates this pair right now. */
  isReady: () => Promise<boolean>;
  signal: AbortSignal | undefined;
}

/**
 * A missing tap is an error only while nothing else can answer: the screen then has to ask for the tap. Every
 * other failure of the browser engine goes on with ours.
 */
async function orElse(preparing: Promise<void>, { run, isReady, signal }: Fallback): Promise<void> {
  try {
    await preparing;
  } catch (error) {
    signal?.throwIfAborted();
    if (error instanceof Error && needsTap(error)) {
      if (await isReady()) return;
      throw error;
    }
    await run();
  }
}

/** The words of a text without case and marks, to see whether two texts say the same. */
function wordsOf(text: string): string[] {
  return text.normalize('NFC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
}

/** A sentence that comes back as it went in was not translated. Names and short texts can rightly stay. */
function isEcho(input: string, output: string): boolean {
  const words = wordsOf(input);
  return words.filter((word) => /\p{L}/u.test(word)).length >= 3 && words.join(' ') === wordsOf(output).join(' ');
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
      return orElse(browser.prepare(from, to, opts), {
        run: () => bergamot.prepare(from, to, opts),
        isReady: async () => (await bergamot.status(from, to)).state === 'ready',
        signal: opts?.signal,
      });
    },
    async translate(request): Promise<TranslationResult> {
      const { text, from, to, signal } = request;
      if (from === to) {
        return { text, engine: 'browser', role: 'first', weak: false, pivot: null, registerUnknown: false, ms: 0 };
      }
      const choice = await choiceFor(from, to);
      const answers: EngineAnswer[] = [];
      const failures: Error[] = [];
      // The first engine that was passed over is the best one, so only it is offered.
      let offer: EngineOffer | undefined;
      for (const id of choice.first) {
        const answer = await ask(id, from, to);
        signal?.throwIfAborted();
        answers.push(answer);
        if (answer.status.state !== 'ready') {
          offer ??= offerFor(answer);
          continue;
        }
        try {
          const result = await engineFor(id).translate(request);
          // Never an answer: a screen would keep it as one.
          if (isEcho(text, result.text)) throw new Error('The engine gave the text back');
          const answered: TranslationResult = { ...result, role: 'first', weak: choice.weak.includes(id) };
          return offer === undefined ? answered : { ...answered, offer };
        } catch (error) {
          signal?.throwIfAborted();
          const failure = error instanceof Error ? error : new Error(String(error));
          failures.push(failure);
          if (needsTap(failure)) offer ??= { engine: id, needs: 'tap' };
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
