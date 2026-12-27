/**
 * One question over the network, and one check of a connection. What every wire protocol has in common stands here:
 *
 *   - It takes fetch as an argument, so the same code runs in a gate, in a door and in a test with a fake server.
 *   - No Referer, no cookies, no cache, no header that names this app (from the first OpenRouter client).
 *   - JSON is asked for in the best way first. A step down happens only on an answer that refused the field, which
 *     costs nothing. A paid question that lost its answer is never asked again by itself.
 *   - Only text of the model leaves here. No thinking, and no words of a provider.
 */
import { z } from 'zod';

import { askPatiently, createSlots } from '../backoff';
import { problemOf, readComplaint, type Complaint } from '../problems';
import {
  BACKOFF,
  isLocal,
  NO_USAGE,
  SCHEMA_LADDER,
  type AccountFacts,
  type AiProblem,
  type AskResult,
  type Dialect,
  type KeyCheck,
  type ModelInfo,
  type Place,
  type Usage,
} from '../port';
import { readJson, systemWithSchema, withoutFence } from '../schema';
import { readEvents } from '../sse';
import type { Surroundings } from '../surroundings';
import { createThoughtFilter, wasOnlyThinking, withoutThoughts } from '../thoughts';
import { CHAT_COMPLETIONS } from './chat';
import { MESSAGES } from './messages';
import { effortFor, isTooLong, lighter, limitOf, mostLetters, type Plan, type Question, type Way } from './plan';
import { NOTHING, type Piece, type WireProtocol } from './protocol';

export interface WireInput {
  /** The fetch of the place where this runs. */
  send: typeof fetch;
  dialect: Dialect;
  /** Not always the one of the dialect: a server may stand at an address that the learner typed. */
  place: Place;
  baseUrl: string;
  /** Read for each request, so a new key counts at once. null: there is none. */
  readKey: () => string | null;
  surroundings: Surroundings;
}

export interface WireAdapter {
  /** It never rejects for a reason that lies outside of this app. */
  ask: (question: Question) => Promise<AskResult>;
  check: () => Promise<KeyCheck>;
}

interface Try {
  result: AskResult;
  /** Set when the provider refused before any work, so another way of asking is free. */
  complaint: Complaint | null;
}

/** The request or its answer broke off. The browser never says why. */
class LostAnswer extends Error {
  override readonly name = 'LostAnswer';
}

/** The three levels of JSON, and each optional field once. */
const MOST_WAYS = SCHEMA_LADDER.length + 3;
const LIST_WAIT_MS = 8000;

function protocolOf(dialect: Dialect): WireProtocol {
  if (dialect.protocol === 'chat-completions') return CHAT_COMPLETIONS;
  if (dialect.protocol === 'anthropic-messages') return MESSAGES;
  throw new Error('No adapter for ' + dialect.protocol);
}

// ───────────────────────── what came back ─────────────────────────

function usageOf({ inputTokens, outputTokens, usd }: Piece, { info, isFree }: { info: ModelInfo; isFree: boolean }): Usage {
  if (isFree) return { inputTokens, outputTokens, usd: 0, usdFrom: 'free' };
  if (usd !== null) return { inputTokens, outputTokens, usd, usdFrom: 'provider' };
  if (info.price === null || inputTokens === null || outputTokens === null) return { inputTokens, outputTokens, usd: null, usdFrom: 'unknown' };
  return { inputTokens, outputTokens, usd: inputTokens * info.price.prompt + outputTokens * info.price.completion, usdFrom: 'computed' };
}

/** What is known after one more piece. A later number replaces an earlier one, a missing one does not. */
function added(sum: Piece, piece: Piece): Piece {
  return {
    words: sum.words + piece.words,
    isThinking: sum.isThinking || piece.isThinking,
    finish: sum.finish === 'refused' ? 'refused' : (piece.finish ?? sum.finish),
    complaint: sum.complaint ?? piece.complaint,
    isEnd: sum.isEnd || piece.isEnd,
    model: piece.model ?? sum.model,
    inputTokens: piece.inputTokens ?? sum.inputTokens,
    outputTokens: piece.outputTokens ?? sum.outputTokens,
    usd: piece.usd ?? sum.usd,
  };
}

function failure(problem: AiProblem, more: { usage?: Usage; retryAfterMs?: number | null; mayHaveRun?: boolean } = {}): AskResult {
  return { ok: false, problem, usage: more.usage ?? NO_USAGE, retryAfterMs: more.retryAfterMs ?? null, mayHaveRun: more.mayHaveRun ?? false };
}

async function textOf(response: Response): Promise<string> {
  try {
    return await response.text();
  } catch (error) {
    throw new LostAnswer('The body broke off.', { cause: error });
  }
}

/** Some servers do not stream although they were asked, so the answer decides. */
function isStreamed(response: Response): boolean {
  return response.headers.get('Content-Type')?.includes('text/event-stream') === true;
}

/** Every event of a stream, or the whole answer as one piece. */
async function* dataOf(response: Response): AsyncGenerator<string, void, undefined> {
  if (!isStreamed(response) || response.body === null) {
    yield await textOf(response);
    return;
  }
  try {
    for await (const event of readEvents(response.body)) yield event.data;
  } catch (error) {
    throw new LostAnswer('The stream broke.', { cause: error });
  }
}

// ───────────────────────── the account ─────────────────────────

const accountSchema = z.object({
  data: z.object({ limit: z.number().nullish(), limit_remaining: z.number().nullish(), expires_at: z.string().nullish() }),
});

function accountOf(text: string): AccountFacts | null {
  const answer = readJson(accountSchema, text);
  if (answer === null) return null;
  const { limit, limit_remaining: left, expires_at: endsAt } = answer.data;
  return { limitUsd: limit ?? null, leftUsd: left ?? null, endsAt: endsAt ?? null };
}

// ───────────────────────── the adapter ─────────────────────────

type Reading = { ok: true; text: string } | { ok: false; problem: AiProblem };

export function createWireAdapter({ send, dialect, place, baseUrl, readKey, surroundings }: WireInput): WireAdapter {
  const protocol = protocolOf(dialect);
  const { modelsPath, askPath } = dialect;
  if (modelsPath === null || askPath === null) throw new Error('No address for ' + dialect.provider);
  const base = baseUrl.replace(/\/+$/u, '');
  const isFree = isLocal(place);
  const policy = isFree ? BACKOFF.local : BACKOFF.cloud;
  const slots = createSlots(policy.parallel);

  function headersWithKey(): Headers {
    const headers = new Headers(dialect.headers);
    const key = readKey();
    if (key === null || dialect.auth === 'none') return headers;
    if (dialect.auth === 'x-api-key') headers.set('x-api-key', key);
    if (dialect.auth !== 'x-api-key') headers.set('Authorization', 'Bearer ' + key);
    return headers;
  }

  /** A redirect is an error: a key goes to the address that the learner chose and to no other. */
  function reach(path: string, init: RequestInit): Promise<Response> {
    return send(base + path, { ...init, referrerPolicy: 'no-referrer', credentials: 'omit', cache: 'no-store', redirect: 'error' });
  }

  const lacksKey = (): boolean => readKey() === null && (dialect.auth === 'bearer' || dialect.auth === 'x-api-key');
  const isOffline = (): boolean => !isFree && !surroundings.isOnline();

  /** Why a request never came back. The browser hides it, so this asks what costs nothing. */
  async function whyLost(signal: AbortSignal | undefined): Promise<AiProblem> {
    if (signal?.aborted === true) return 'stopped';
    if (isOffline()) return 'offline';
    const permission = await surroundings.permission(place);
    // At a typed address nobody knows whether the browser had a question at all.
    if (permission === 'prompt' && isFree) return 'permission-needed';
    if (permission === 'denied') return 'permission-denied';
    return 'unreachable';
  }

  /** null: none. While the browser asks the learner the request waits, and a limit would answer before they do. */
  async function limitOfRead(): Promise<AbortSignal | null> {
    return (await surroundings.permission(place)) === 'prompt' ? null : AbortSignal.timeout(LIST_WAIT_MS);
  }

  async function read(path: string): Promise<Reading> {
    const signal = await limitOfRead();
    try {
      const response = await reach(path, { headers: headersWithKey(), signal });
      if (response.ok) return { ok: true, text: await textOf(response) };
      const problem = problemOf(await readComplaint(response), dialect);
      // Nothing that speaks this protocol stands at this address.
      if (response.status === 404) return { ok: false, problem: 'unreachable' };
      return { ok: false, problem: response.status === 403 && problem === 'refused' ? 'key-rejected' : problem };
    } catch {
      return { ok: false, problem: await whyLost(undefined) };
    }
  }

  /** A question that lost its answer. At a paid place nobody knows whether it ran, unless the key was bad. */
  async function lost(signal: AbortSignal | undefined): Promise<AskResult> {
    const problem = await whyLost(signal);
    if (problem !== 'unreachable' || isFree) return failure(problem, { mayHaveRun: !isFree });
    const list = await read(modelsPath ?? '');
    if (!list.ok) return failure(list.problem, { mayHaveRun: list.problem !== 'key-rejected' });
    return failure(dialect.errorsReadable ? 'unreachable' : 'opaque', { mayHaveRun: true });
  }

  function wayOf({ info, request }: Question, plan: Plan): Way {
    return { dialect, plan, effort: plan.without.includes('effort') ? null : effortFor(request.thinking, info.caps.effort) };
  }

  function post({ info, request }: Question, { way, isStream }: { way: Way; isStream: boolean }): Promise<Response> {
    const { plan, effort } = way;
    // A local server holds the model to the schema by a grammar and does not show it the schema.
    const needsWords = request.json !== undefined && (plan.level !== 'strict' || isFree);
    const body = protocol.bodyOf({
      dialect,
      model: info.id,
      request,
      level: plan.level,
      system: needsWords && request.json !== undefined ? systemWithSchema(request.system, request.json) : request.system,
      effort,
      maxTokens: limitOf({ info, request }, way),
      temperature: plan.without.includes('temperature') || info.caps.takesTemperature === false ? null : (request.temperature ?? null),
      isStream,
      asksUsage: !plan.without.includes('usage'),
    });
    const headers = headersWithKey();
    headers.set('Content-Type', 'application/json');
    return reach(askPath ?? '', { method: 'POST', headers, body: JSON.stringify(body), signal: request.signal ?? null });
  }

  async function listen(question: Question, { response, way, startedAt }: { response: Response; way: Way; startedAt: number }): Promise<AskResult> {
    const { info, request } = question;
    const most = mostLetters(question, way);
    const filter = createThoughtFilter();
    let heard: Piece = NOTHING;
    let firstAt: number | null = null;
    let shown = '';
    let isCut = false;

    function show(all: string): void {
      const words = all.slice(0, most - shown.length);
      isCut ||= words.length < all.length;
      if (words === '') return;
      firstAt ??= surroundings.now();
      shown += words;
      request.onDelta?.(words);
    }

    for await (const data of dataOf(response)) {
      const piece = protocol.readPiece(data);
      if (piece === null) return failure('failed', { mayHaveRun: !isFree });
      heard = added(heard, piece);
      show(filter.push(piece.words));
      if (piece.isEnd || piece.complaint !== null || isCut) break;
    }
    show(filter.end());

    const usage = usageOf(heard, { info, isFree });
    if (heard.complaint !== null || heard.finish === 'failed') {
      const problem = heard.complaint === null ? 'overloaded' : problemOf(heard.complaint, dialect);
      const hasWorked = heard.isThinking || heard.words !== '';
      return failure(problem, { usage, retryAfterMs: hasWorked ? null : (heard.complaint?.retryAfterMs ?? null), mayHaveRun: hasWorked && !isFree });
    }
    if (heard.finish === 'refused') return failure('refused', { usage });
    const hasEnd = heard.finish !== null || heard.isEnd || isCut;
    if (!hasEnd && isStreamed(response)) throw new LostAnswer('The answer has no end.');
    // A body of status 200 that is no answer at all.
    if (!hasEnd && heard.words === '') return failure('failed', { usage });

    const text = withoutThoughts(shown);
    const isFull = heard.finish === 'length' || isCut;
    if (wasOnlyThinking({ text, isFull: isFull || heard.isThinking, outputTokens: usage.outputTokens })) {
      // Without a price the caller has to count with the worst case.
      return failure('cut-off', { usage, mayHaveRun: usage.usd === null });
    }
    const total = surroundings.now() - startedAt;
    return {
      ok: true,
      text: request.json === undefined ? text : withoutFence(text),
      finish: isFull ? 'length' : 'stop',
      usage,
      schemaLevel: way.plan.level,
      model: heard.model ?? info.id,
      ms: { first: firstAt === null ? total : firstAt - startedAt, total },
    };
  }

  async function once(question: Question, plan: Plan): Promise<Try> {
    const { info, request } = question;
    const way = wayOf(question, plan);
    // Also where nobody listens, when there is room for thinking: only a stream can be ended once the words are enough.
    const wantsStream = request.onDelta !== undefined || mostLetters(question, way) < Infinity;
    const isStream = wantsStream && info.caps.canStream && (request.json === undefined || info.caps.canStreamWithSchema);
    const startedAt = surroundings.now();
    try {
      const response = await post(question, { way, isStream }).catch((error: Error) => {
        throw new LostAnswer('No answer came.', { cause: error });
      });
      if (response.ok) return { result: await listen(question, { response, way, startedAt }), complaint: null };
      const complaint = await readComplaint(response);
      return { result: failure(problemOf(complaint, dialect), { retryAfterMs: complaint.retryAfterMs }), complaint };
    } catch (error) {
      if (!(error instanceof LostAnswer)) throw error;
      return { result: await lost(request.signal), complaint: null };
    }
  }

  function problemBefore(question: Question): AiProblem | null {
    if (question.request.signal?.aborted === true) return 'stopped';
    if (lacksKey()) return 'needs-key';
    if (isOffline()) return 'offline';
    return isTooLong(question) ? 'too-long' : null;
  }

  async function ask(question: Question): Promise<AskResult> {
    const { info, request } = question;
    const early = problemBefore(question);
    if (early !== null) return failure(early);
    const release = await slots.take({ isBackground: request.background === true, signal: request.signal });
    if (release === null) return failure('stopped');

    let hasSpoken = false;
    // Kept over the waits, so a second try starts with the way that was not refused.
    let plan: Plan = { level: request.json === undefined ? null : info.caps.schema, without: [] };
    const listened: Question = {
      info,
      request: request.onDelta === undefined ? request : { ...request, onDelta: (words) => {
        hasSpoken = true;
        request.onDelta?.(words);
      } },
    };

    async function inTheBestWay(): Promise<AskResult> {
      let { result, complaint } = await once(listened, plan);
      for (let way = 2; way <= MOST_WAYS && !result.ok && complaint !== null; way += 1) {
        const hadTemperature = !plan.without.includes('temperature') && info.caps.takesTemperature !== false && request.temperature !== undefined;
        const next = lighter(plan, { complaint, problem: result.problem, dialect, levels: protocol.levels, hadTemperature });
        if (next === null) return result;
        plan = next;
        ({ result, complaint } = await once(listened, plan));
      }
      return result;
    }

    try {
      return await askPatiently({ policy, ask: inTheBestWay, canRepeat: () => !hasSpoken, sleep: surroundings.sleep, random: surroundings.random, signal: request.signal });
    } finally {
      release();
    }
  }

  async function check(): Promise<KeyCheck> {
    if (lacksKey()) return { ok: false, problem: 'needs-key' };
    // The list of OpenRouter is open to everyone. Only this second read tells whether the key is good.
    const [list, account] = await Promise.all([read(modelsPath ?? ''), dialect.provider === 'openrouter' ? read('/key') : null]);
    if (account !== null && !account.ok) return account;
    if (!list.ok) return list;
    const models = protocol.readModels(list.text, { dialect, place });
    if (models === null) return { ok: false, problem: 'unreachable' };
    return { ok: true, models, account: account === null ? null : accountOf(account.text) };
  }

  return { ask, check };
}
