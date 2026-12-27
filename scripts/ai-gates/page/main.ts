/** The page of the device run: the app's own model modules behind one function that run.ts calls. */
import { detectCapability } from '#app/lib/ai/capability';
import type { LanguageModel } from '#app/lib/ai/contracts';
import { getLanguageModel, getPacks } from '#app/lib/ai/device';
import { MODEL_PACKS } from '#app/lib/ai/lm/client';
import { createHandler, plain, recording, type Outcome } from '../handle';
import { replySchema, requestSchema, type Raw } from './protocol';

const recorded: Raw[] = [];

async function recordingModel(): Promise<LanguageModel | null> {
  const model = await getLanguageModel();
  return model === null ? null : recording(model, recorded);
}

const features = createHandler({ model: recordingModel });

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

async function handle(input: string): Promise<Outcome> {
  const request = requestSchema.parse(JSON.parse(input));
  switch (request.kind) {
    case 'capability':
      return { ...plain('ok'), tier: (await detectCapability()).tier };
    case 'prepare':
      return prepare();
    case 'load':
      return loadModel();
    default:
      return features(request);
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
