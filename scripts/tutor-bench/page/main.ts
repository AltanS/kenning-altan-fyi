/**
 * The page of the tutor bench: the model worker of the app on any LiteRT model file, behind one function that
 * device.ts calls. The production client takes only the pinned file, so this page speaks to the worker itself.
 */
import type { LanguageModel } from '#app/lib/ai/contracts';
import { DEVICE_RULES } from '#app/lib/ai/lm/device-models';
import { ModelError } from '#app/lib/ai/lm/errors';
import { createSession, type Session } from '#app/lib/ai/lm/session';
import { OPFS_FOLDER } from '#app/lib/packs/read';
import { z } from 'zod';

import { createHandler, plain, recording, type Outcome } from '../../ai-gates/handle';
import { replySchema, requestSchema, type Raw } from '../../ai-gates/page/protocol';
import { TALKS, WAYS } from '../ways';

const ENGINE = 'litertlm_wasm_internal.js';

const benchSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('bench-load'), file: z.string(), bytes: z.number(), engine: z.string() }),
  z.strictObject({ kind: z.literal('bench-way'), way: z.enum(WAYS) }),
]);

const recorded: Raw[] = [];
let session: Session | null = null;
let modelId = '';

/** The worker reads a big file from the private folder of the origin, so it goes there first, once. */
async function keep(file: string, bytes: number): Promise<void> {
  const root = await navigator.storage.getDirectory();
  const folder = await root.getDirectoryHandle(OPFS_FOLDER, { create: true });
  const entry = await folder.getFileHandle(file, { create: true });
  if ((await entry.getFile()).size === bytes) return;
  const response = await fetch(`/packs/${file}`);
  if (!response.ok || response.body === null) throw new Error(`No file ${file}.`);
  await response.body.pipeTo(await entry.createWritable());
}

const model: LanguageModel = {
  get modelId() {
    return modelId;
  },
  runtime: 'litert',
  status: async () => ({ state: session === null ? 'needs-download' : 'ready' }),
  load: async () => {},
  unload: async () => session?.end(new ModelError(null, 'Unloaded.')),
  generate(request) {
    if (session === null) throw new Error('No model is loaded.');
    const job = {
      system: request.system,
      messages: request.messages,
      maxTokens: request.maxTokens,
      temperature: request.temperature ?? 0,
    };
    return session.generate(job, (chunk) => request.onToken?.(chunk)).done;
  },
};

const source = async () => recording(model, recorded);
const handlers = {
  A: createHandler({ model: source, partnerFor: TALKS.A }),
  B: createHandler({ model: source, partnerFor: TALKS.B }),
  C: createHandler({ model: source, partnerFor: TALKS.C }),
};
let way: keyof typeof handlers = 'A';

async function load(file: string, bytes: number, engine: string): Promise<Outcome> {
  modelId = file;
  await keep(file, bytes);
  const worker = new Worker(new URL('../../../app/lib/ai/lm/litert.worker.ts', import.meta.url));
  const opened = createSession(worker, (error) => console.log(`broken: ${error.message}`));
  const urls = { wasmUrl: `/packs/${engine}/${ENGINE}`, modelUrl: `/packs/${file}` };
  await opened.load({ ...urls, contextTokens: DEVICE_RULES.shortTokens }, () => {});
  session = opened;
  return plain('ok');
}

async function handle(input: string): Promise<Outcome> {
  const json: unknown = JSON.parse(input);
  const bench = benchSchema.safeParse(json);
  if (bench.success && bench.data.kind === 'bench-load')
    return load(bench.data.file, bench.data.bytes, bench.data.engine);
  if (bench.success && bench.data.kind === 'bench-way') {
    way = bench.data.way;
    return plain('ok');
  }
  const request = requestSchema.parse(json);
  if (request.kind === 'capability' || request.kind === 'prepare')
    throw new Error('The bench page has no such request.');
  if (request.kind === 'load') return plain('ok');
  return handlers[way](request);
}

async function call(input: string): Promise<string> {
  recorded.length = 0;
  const started = performance.now();
  const outcome = await handle(input);
  return JSON.stringify(replySchema.parse({ ...outcome, raw: recorded, ms: Math.round(performance.now() - started) }));
}

Object.assign(window, { benchCall: call });
document.title = 'ready';
