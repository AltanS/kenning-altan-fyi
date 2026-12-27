/**
 * The model that the browser brings itself, through the Prompt API of Chrome and Edge. It is a desk of the page and has
 * no gate: no worker has this API, and there is neither a key nor an address.
 *
 *   - One session for each question. A session remembers what was said, and one that failed once can fail for ever.
 *   - A question never starts a download, because the model has several gigabytes. Only `download` does, in a tap.
 */
import { builtInStatus, makeBuiltIn } from '#app/lib/ai/built-in';
import type { EngineStatus } from '#app/lib/ai/contracts';
import { EngineError } from '#app/lib/ai/translate/engine-error';
import type { Lang } from '#app/lib/lang';
import { createSlots } from '../backoff';
import type { Desk } from '../desks';
import { BACKOFF, defaultCaps, dialectOf, type AiProblem, type AskRequest, type AskResult, type ModelInfo, type SchemaLevel, type Usage } from '../port';
import { systemWithSchema, withoutFence } from '../schema';
import { MOST_LETTERS_PER_TOKEN } from './plan';

export interface BrowserModel extends Desk {
  /** Whether the model is there for a question and an answer in these languages. */
  status: (langs: readonly Lang[]) => Promise<EngineStatus>;
  /** Call inside the tap, or it rejects with the reason 'needs-tap'. The browser keeps the model, for every site. */
  download: (langs: readonly Lang[], opts?: DownloadOptions) => Promise<void>;
}

export interface DownloadOptions {
  /** 0 to 1. The browser tells no size. */
  onProgress?: (progress: number) => void;
  signal?: AbortSignal;
}

export interface BrowserModelEnv {
  /** null where the browser has no Prompt API. */
  api: () => ChromeLanguageModelApi | null;
  isEdge: () => boolean;
  /** Whether a tap is going on right now. */
  isTapped: () => boolean;
  wait: (ms: number) => Promise<void>;
  now: () => number;
}

export function browserModelEnv(): BrowserModelEnv {
  return {
    api: () => ('LanguageModel' in globalThis ? LanguageModel : null),
    isEdge: () => /\bEdg\//u.test(navigator.userAgent),
    isTapped: () => navigator.userActivation.isActive,
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now: () => performance.now(),
  };
}

const DIALECT = dialectOf('browser');
/** The browser counts no tokens for us, and nobody pays for them. */
const FREE: Usage = { inputTokens: null, outputTokens: null, usd: 0, usdFrom: 'free' };

/** By the name of the error, as the standard lists them. Every other one is a model that broke. */
const PROBLEMS: ReadonlyMap<string, AiProblem> = new Map<string, AiProblem>([
  ['AbortError', 'stopped'],
  ['QuotaExceededError', 'too-long'],
  // The browser read the answer first and holds it back.
  ['NotReadableError', 'refused'],
  ['NotSupportedError', 'no-language'],
]);

function failure(problem: AiProblem): AskResult {
  return { ok: false, problem, usage: FREE, retryAfterMs: null, mayHaveRun: false };
}

function inLanguages(langs: readonly Lang[]): ChromeLanguageModelOptions {
  const text = [{ type: 'text' as const, languages: [...langs] }];
  return { expectedInputs: text, expectedOutputs: text };
}

async function* wordsOf(stream: ReadableStream<string>): AsyncGenerator<string, void, undefined> {
  const reader = stream.getReader();
  for (let part = await reader.read(); !part.done; part = await reader.read()) yield part.value;
}

interface Question {
  api: ChromeLanguageModelApi;
  info: ModelInfo;
  request: AskRequest;
  /** null: the answer is no JSON. */
  level: SchemaLevel | null;
}

export function createBrowserModel(env: BrowserModelEnv): BrowserModel {
  const slots = createSlots(BACKOFF.local.parallel);
  let progress: number | null = null;

  async function status(langs: readonly Lang[]): Promise<EngineStatus> {
    const api = env.api();
    if (api === null) return { state: 'unavailable' };
    if (progress !== null) return { state: 'downloading', progress };
    return builtInStatus(api.availability(inLanguages(langs)));
  }

  /** null: the model can be asked in these languages. */
  async function problemWith(langs: readonly Lang[]): Promise<AiProblem | null> {
    const { state } = await status(langs);
    if (state === 'ready') return null;
    if (state !== 'unavailable') return 'not-installed';
    return (await status(['en'])).state === 'unavailable' ? 'not-supported' : 'no-language';
  }

  async function answerTo({ api, info, request, level }: Question): Promise<AskResult> {
    const { json, signal, onDelta } = request;
    const [last] = request.messages.slice(-1);
    if (last === undefined) throw new Error('A question has at least one message.');
    const system = json === undefined || level === 'strict' ? request.system : systemWithSchema(request.system, json);
    const initialPrompts: ChromePrompt[] = [{ role: 'system', content: system }, ...request.messages.slice(0, -1)];
    const isShown = json === undefined || info.caps.canStreamWithSchema;
    const most = request.maxTokens * MOST_LETTERS_PER_TOKEN;
    const startedAt = env.now();
    let firstAt: number | null = null;
    let text = '';
    let isCut = false;

    const session = await makeBuiltIn({
      make: (monitor) => api.create({ ...inLanguages(request.langs ?? DIALECT.langs ?? []), initialPrompts, signal, monitor }),
      wait: env.wait,
    });
    try {
      const stream = session.promptStreaming(last.content, { signal, responseConstraint: level === 'strict' ? json?.schema : undefined });
      for await (const words of wordsOf(stream)) {
        const fitting = words.slice(0, most - text.length);
        firstAt ??= env.now();
        text += fitting;
        if (isShown && fitting !== '') onDelta?.(fitting);
        // The browser takes no limit, and a small model can go round in circles.
        isCut = fitting.length < words.length;
        if (isCut) break;
      }
    } finally {
      // This also ends an answer that was cut.
      session.destroy();
    }
    const total = env.now() - startedAt;
    return {
      ok: true,
      text: json === undefined ? text : withoutFence(text),
      finish: isCut ? 'length' : 'stop',
      usage: FREE,
      schemaLevel: level,
      model: info.id,
      ms: { first: firstAt === null ? total : firstAt - startedAt, total },
    };
  }

  async function inTheBestWay(question: Omit<Question, 'level'>): Promise<AskResult> {
    if (question.request.json === undefined) return answerTo({ ...question, level: null });
    if (question.info.caps.schema !== 'strict') return answerTo({ ...question, level: 'none' });
    try {
      return await answerTo({ ...question, level: 'strict' });
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== 'NotSupportedError') throw error;
      return answerTo({ ...question, level: 'none' });
    }
  }

  return {
    status,
    async download(langs, { onProgress, signal } = {}) {
      const api = env.api();
      if (api === null) throw new Error('This browser brings no model.');
      // Chrome 159 is content with any tap that this page ever had, and then loads four gigabytes.
      if (!env.isTapped()) throw new EngineError('needs-tap');
      progress = 0;
      try {
        // Nothing is awaited before this line: the browser starts a download only inside the tap.
        const session = await makeBuiltIn({
          make: (monitor) => api.create({ ...inLanguages(langs), signal, monitor }),
          onProgress: (loaded) => {
            progress = loaded;
            onProgress?.(loaded);
          },
          wait: env.wait,
        });
        session.destroy();
      } finally {
        progress = null;
      }
    },
    async check() {
      const problem = await problemWith(['en']);
      if (problem !== null) return { ok: false, problem };
      const name = env.isEdge() ? { id: 'aion-instruct', name: 'Aion Instruct' } : { id: 'gemini-nano', name: 'Gemini Nano' };
      return { ok: true, models: [{ ...name, caps: defaultCaps(DIALECT), capsFrom: 'default', price: null, priceFrom: 'free', langs: DIALECT.langs }], account: null };
    },
    async ask(info, request) {
      const { signal, background = false } = request;
      const api = env.api();
      if (api === null) return failure('not-supported');
      const release = await slots.take({ isBackground: background, signal });
      if (release === null) return failure('stopped');
      try {
        const problem = await problemWith(request.langs ?? ['en']);
        return problem === null ? await inTheBestWay({ api, info, request }) : failure(problem);
      } catch (error) {
        if (signal?.aborted === true) return failure('stopped');
        // The model went away since the last look, and only a tap can bring it back.
        if (error instanceof EngineError) return failure('not-installed');
        if (!(error instanceof DOMException)) throw error;
        return failure(PROBLEMS.get(error.name) ?? 'device-failed');
      } finally {
        release();
      }
    },
  };
}
