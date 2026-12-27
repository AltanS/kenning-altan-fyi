/** The page of the device run: the app's own model modules behind one function that run.ts calls. */
import { detectCapability } from '#app/lib/ai/capability';
import type { LanguageModel } from '#app/lib/ai/contracts';
import { getDeviceEngine, getPacks } from '#app/lib/ai/device';
import { DEVICE_MODELS, offersFor, type DeviceModel } from '#app/lib/ai/lm/device-models';
import { createHandler, plain, recording, type Outcome } from '../handle';
import { replySchema, requestSchema, type Raw } from './protocol';

const recorded: Raw[] = [];

/** The file that this device is offered first. */
async function offeredFile(): Promise<DeviceModel> {
  const offer = offersFor(await detectCapability()).find(({ kind }) => kind === 'first');
  const file = DEVICE_MODELS.find(({ packId }) => packId === offer?.packId);
  if (file === undefined) throw new Error('This browser has no model: the tier is not c or d.');
  return file;
}

const recordingModel = async (): Promise<LanguageModel> => recording(getDeviceEngine().of(await offeredFile()), recorded);

const features = createHandler({ model: recordingModel });

async function loadModel(): Promise<Outcome> {
  const model = getDeviceEngine().of(await offeredFile());
  await model.load();
  return { ...plain('ok'), modelId: model.modelId };
}

async function prepare(): Promise<Outcome> {
  const { enginePackId, packId } = await offeredFile();
  for (const id of [enginePackId, packId]) {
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
