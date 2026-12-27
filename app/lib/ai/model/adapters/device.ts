/**
 * The desk of our own engine: a question of the port goes to one model file on this device, and nothing goes anywhere
 * else. Which file that is stands in the ref ("gemma-4-E4B-it-web@3904d826"). The engine has one queue and one file in
 * memory (lm/client.ts).
 */
import type { DeviceEngine } from '#app/lib/ai/lm/client';
import { DEVICE_RULES, fileOf, modelIdOf, type DeviceModel } from '#app/lib/ai/lm/device-models';
import { ModelError } from '#app/lib/ai/lm/errors';
import { readFilesHere, type FilesHereDeps } from '#app/lib/ai/lm/files-here';
import type { Desk } from '../desks';
import { deviceModelName } from '../names';
import { defaultCaps, dialectOf, NO_USAGE, type AiProblem, type AskRequest, type AskResult, type KeyCheck, type ModelInfo, type Usage } from '../port';
import { systemWithSchema, withoutFence } from '../schema';
import { createThoughtFilter, wasOnlyThinking, withoutThoughts } from '../thoughts';
import { inputTokensOf } from './plan';

export interface DeviceDeskDeps extends FilesHereDeps {
  engine: Pick<DeviceEngine, 'of' | 'mostTokens'>;
  /** The pack ids that broke twice here. */
  stopped: () => Promise<readonly string[]>;
  now: () => number;
}

const CAPS = defaultCaps(dialectOf('device'));

function failure(problem: AiProblem, usage: Usage = NO_USAGE): AskResult {
  return { ok: false, problem, usage, retryAfterMs: null, mayHaveRun: false };
}

export function createDeviceDesk({ engine, packs, capability, stopped, now }: DeviceDeskDeps): Desk {
  function infoOf(file: DeviceModel): ModelInfo[] {
    const id = modelIdOf(file);
    if (id === null) return [];
    const caps = { ...CAPS, contextTokens: engine.mostTokens(file) };
    return [{ id, name: deviceModelName(file.family), caps, capsFrom: 'default', price: null, priceFrom: 'free' }];
  }

  /** Reads what is on the device and starts nothing. A file that has stopped is listed as long as another one works. */
  async function check(): Promise<KeyCheck> {
    const { canRunAny, files } = await readFilesHere({ packs, capability });
    if (!canRunAny) return { ok: false, problem: 'not-supported' };
    if (files.length === 0) return { ok: false, problem: 'not-installed' };
    const off = new Set(await stopped());
    if (files.every(({ packId }) => off.has(packId))) return { ok: false, problem: 'device-failed' };
    return { ok: true, account: null, models: files.flatMap(infoOf) };
  }

  async function problemOf(error: Error, { packId }: DeviceModel): Promise<AiProblem> {
    if (!(error instanceof ModelError)) throw error;
    if (error.reason === 'other-tab') return 'other-tab';
    // The file is gone, or it is not the one that this app knows. Both need a new download.
    if (error.reason === 'evicted' || error.reason === 'hash' || (await packs.installed(packId)) === null) return 'not-installed';
    return 'device-failed';
  }

  async function answer(file: DeviceModel, request: AskRequest): Promise<AskResult> {
    const { json, onDelta } = request;
    const inputTokens = inputTokensOf(request);
    const left = engine.mostTokens(file) - inputTokens;
    if (left <= 0) return failure('too-long');

    const filter = createThoughtFilter();
    let firstAt: number | null = null;
    const show = (words: string): void => {
      if (words !== '') onDelta?.(words);
    };
    const { text: written, finish, stats } = await engine.of(file).generate({
      system: json === undefined ? request.system : systemWithSchema(request.system, json),
      messages: request.messages,
      maxTokens: Math.min(request.maxTokens, left),
      inputTokens,
      background: request.background === true,
      idleMs: request.messages.length > 1 ? DEVICE_RULES.talkIdleMs : DEVICE_RULES.idleMs,
      onToken: (chunk) => {
        firstAt ??= now();
        show(filter.push(chunk));
      },
      ...(request.temperature === undefined ? null : { temperature: request.temperature }),
      ...(request.signal === undefined ? null : { signal: request.signal }),
    });
    const usage: Usage = { inputTokens: stats.inputTokens ?? null, outputTokens: stats.tokens, usd: 0, usdFrom: 'free' };
    if (finish === 'abort') return failure('stopped', usage);
    show(filter.end());

    const text = withoutThoughts(written);
    const isFull = finish === 'length';
    if (wasOnlyThinking({ text, isFull, outputTokens: stats.tokens })) return failure('cut-off', usage);
    return {
      ok: true,
      text: json === undefined ? text : withoutFence(text),
      finish: isFull ? 'length' : 'stop',
      usage,
      schemaLevel: json === undefined ? null : 'none',
      model: modelIdOf(file) ?? file.file,
      // The clock of the engine starts when the model is in memory and free, so a first start does not count as slow.
      ms: { first: stats.ttftMs, total: stats.ttftMs + (firstAt === null ? 0 : now() - firstAt) },
    };
  }

  async function ask({ id }: ModelInfo, request: AskRequest): Promise<AskResult> {
    if (request.signal?.aborted === true) return failure('stopped');
    const file = fileOf(id);
    if (file === null) return failure('not-installed');
    try {
      return await answer(file, request);
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      return failure(await problemOf(error, file));
    }
  }

  return { check, ask };
}
